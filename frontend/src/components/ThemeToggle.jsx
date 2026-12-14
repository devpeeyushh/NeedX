import {useLayoutEffect, useState} from 'react'
import {Sun, Moon} from 'lucide-react'

const key = 'needx:workspace-theme'
export default function ThemeToggle(){
 const [dark,setDark]=useState(()=>{
  try{return localStorage.getItem(key)==='dark'}catch{return false}
 })
 useLayoutEffect(()=>{
  const root=document.documentElement
  root.classList.toggle('workspace-dark',dark)
  return ()=>root.classList.remove('workspace-dark')
 },[dark])
 function toggle(){
  setDark(!dark)
  try{localStorage.setItem(key,dark?'light':'dark')}catch{/* Session-only when storage is blocked. */}
 }
 return <button type="button" className="button button-secondary theme-toggle" onClick={toggle}>
  {dark?<Sun size={17}/>:<Moon size={17}/>}{dark?'Light mode':'Dark mode'}
 </button>
}
