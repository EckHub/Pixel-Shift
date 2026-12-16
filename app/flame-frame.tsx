import { useEffect, useRef } from "react"

// Flowing tongues of fire and rising embers around the four edges of the poster.
export function FlameFrame() {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const canvas = ref.current!
    const ctx = canvas.getContext("2d")
    if (!ctx) return
    const reduced = matchMedia("(prefers-reduced-motion: reduce)")
    let frame = 0, previous = -100
    const paint = (ms: number) => {
      if (ms - previous < 32) { frame = requestAnimationFrame(paint); return }
      previous = ms
      const w = canvas.clientWidth, h = canvas.clientHeight, t = ms / 1000
      const dpr = Math.min(2, window.devicePixelRatio)
      if (canvas.width !== Math.round(w*dpr) || canvas.height !== Math.round(h*dpr)) {
        canvas.width = Math.round(w*dpr); canvas.height = Math.round(h*dpr)
      }
      ctx.setTransform(dpr,0,0,dpr,0,0)
      ctx.clearRect(0,0,w,h)
      ctx.globalCompositeOperation = "lighter"
      for (let edge=0;edge<4;edge++) {
        const length = (edge%2 ? h : w)-36
        ctx.save()
        ctx.translate(edge===1 || edge===2 ? w-18 : 18,edge>=2 ? h-18 : 18)
        ctx.rotate(edge*Math.PI/2)
        const fire=ctx.createLinearGradient(0,2,0,-15)
        fire.addColorStop(0,"#ffcb5ad9");fire.addColorStop(.25,"#ff6317ca")
        fire.addColorStop(.65,"#ec320885");fire.addColorStop(1,"#ae280000")
        ctx.fillStyle=fire
        for(let i=0;i<length+1;i+=4){
          const phase=i*1.33+edge*76
          const wave=Math.sin(i*.14+t*5)+Math.sin(phase-t*6.2)
          const height=7+wave*2.4+3*Math.sin(phase*3+t*4)
          const drift=3*Math.sin(phase+t*4)-Math.sin(edge*Math.PI/2)*4
          ctx.beginPath();ctx.moveTo(i-4,1)
          ctx.bezierCurveTo(i-2,-height*.8,i+drift-3,-height*.4,i+drift,-height)
          ctx.bezierCurveTo(i+drift+1,-height*.45,i+4,-height*.6,i+4,1)
          ctx.fill()
          if(i%16===0){
            const age=(t*1.1+phase*.31)%1
            ctx.save()
            ctx.fillStyle="rgba(255,181,64,"+(1-age)+")"
            ctx.fillRect(i+drift*age,-3-age*14,1.3,1.7)
            ctx.restore()
          }
        }
        ctx.restore()
      }
      if (!reduced.matches) frame=requestAnimationFrame(paint)
    }
    const restart = () => { cancelAnimationFrame(frame); frame=requestAnimationFrame(paint) }
    const observer = new ResizeObserver(restart)
    observer.observe(canvas)
    reduced.addEventListener("change",restart)
    return () => { observer.disconnect(); reduced.removeEventListener("change",restart); cancelAnimationFrame(frame) }
  },[])
  return <canvas ref={ref} className="flame-frame" aria-hidden="true"/>
}
