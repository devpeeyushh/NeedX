FROM node:24-bookworm-slim AS frontend
WORKDIR /project
COPY frontend/package*.json frontend/
RUN npm --prefix frontend ci
COPY frontend frontend
COPY data/sample.json data/
RUN npm --prefix frontend run build

FROM python:3.12-slim
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1
WORKDIR /project/backend
COPY backend/requirements.txt .
RUN python -m pip install --no-cache-dir -r requirements.txt
COPY backend/app app
COPY backend/migrations migrations
COPY backend/alembic.ini .
COPY data /project/data
COPY --from=frontend /project/site /project/site
USER 10001
EXPOSE 8000
CMD ["python", "-m", "uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000"]
