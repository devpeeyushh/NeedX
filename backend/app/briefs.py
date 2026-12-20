"""Capture one regional summary per India inventory day, independent of web traffic."""
from base64 import b64encode
import csv
from io import BytesIO, StringIO
import json
import logging
from typing import Literal

from fastapi import HTTPException
from reportlab.pdfgen.canvas import Canvas
from sqlalchemy import text

from app.db import engine
from app.intelligence import assess


def snapshot(db):
    day=db.scalar(text("SELECT stock_day()"))
    query=text("SELECT summary FROM regional_briefs WHERE day=:day")
    stored=db.scalar(query,dict(day=day))
    if stored:
        return stored
    # Multiple API replicas may wake at once. Only one needs to fit the forecasts.
    db.execute(text("SELECT pg_advisory_xact_lock(721009, 10)"))
    stored=db.scalar(query,dict(day=day))
    if stored:
        return stored
    result=assess(db,("",7))
    if not result["rows"]:
        raise HTTPException(503,"Forecast history unavailable.")
    names=dict(db.execute(text("SELECT id,name FROM facilities")).all())
    rows=[[names[r["id"]],r["total"],r["short"],r["priority"]] for r in result["rows"]]
    brief=dict(day=day.isoformat(),score=result["score"],rows=rows)
    db.execute(text("INSERT INTO regional_briefs(day,summary) VALUES (:day,CAST(:data AS jsonb))"),
               dict(day=day,data=json.dumps(brief)))
    return brief


def schedule(stop):
    while not stop.wait(30):
        try:
            with engine.begin() as db:
                snapshot(db)
        except Exception:
            logging.getLogger(__name__).exception("Daily summary failed. Will retry.")


def pdf(brief):
    stream=BytesIO()
    canvas=Canvas(stream,pagesize=(595,842))
    canvas.setTitle("NeedX regional readiness "+brief["day"])
    for i,row in enumerate(brief["rows"]):
        n=i%32
        if not n:
            if i:
                canvas.showPage()
            canvas.setFillColorRGB(.03,.12,.15)
            canvas.rect(0,734,595,108,fill=1,stroke=0)
            canvas.setFillColorRGB(.45,.92,.89)
            canvas.setFont("Helvetica-Bold",11)
            canvas.drawString(34,812,"NeedX    /    "+brief["day"]+" IST    /    Synthetic data")
            canvas.setFont("Helvetica-Bold",20)
            canvas.drawString(34,773,f"7-day regional readiness    {brief['score']}%")
            canvas.setFillColorRGB(.05,.22,.24)
            canvas.setFont("Helvetica-Bold",10)
            canvas.drawString(34,708,"Hospital")
            for x,label in zip([385,460,557],["Supplies","Gaps","Worst gap %"]):
                canvas.drawRightString(x,708,label)
            canvas.setFont("Helvetica",9)
            canvas.drawString(34,42,"Readiness is the share of assessed hospitals covering every forecast supply for seven days.")
            canvas.drawRightString(557,42,str(i//32+1))
        y=686-19*n
        canvas.setFont("Helvetica",9)
        canvas.drawString(34,y,row[0][:56])
        for x,value in zip([385,460,557],row[1:]):
            canvas.drawRightString(x,y,str(value))
    canvas.save()
    return stream.getvalue()


def export(db, kind: Literal["csv","pdf"]):
    data=snapshot(db)
    if kind=="csv":
        stream=StringIO()
        writer=csv.writer(stream)
        writer.writerow(["Date IST","Synthetic hospital","Supplies","7-day gaps","Worst gap %","Regional readiness %"])
        for name,*values in data["rows"]:
            if name.lstrip().startswith(("=","+","-","@")):
                name="'"+name
            writer.writerow([data["day"],name,*values,data["score"]])
        content=stream.getvalue().encode("utf-8-sig")
    else:
        content=pdf(data)
    return dict(day=data["day"],data=b64encode(content).decode("ascii"))
