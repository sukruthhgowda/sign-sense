import { createFileRoute, Link } from '@tanstack/react-router';
import { ArrowUpRight, ArrowRight, ScanLine, AudioLines, Fingerprint, ShieldCheck, Hand } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Brand } from '@/components/signsense/brand';
import welcomeImage from '@/assets/signsense-expression.jpg';
import { VoiceWave } from '@/components/signsense/voice-wave';
export const Route = createFileRoute('/')({
  head: () => ({ meta: [
    { title: 'Sign Sense — Every gesture has a voice' },
    { name: 'description', content: 'A personal space for sign language. Translate your trained hand signs to text and speech, and build your own sign vocabulary with Sign Sense.' },
    { property: 'og:title', content: 'Sign Sense — Every gesture has a voice' },
    { property: 'og:description', content: 'Make yourself understood. Real-time two-hand tracking and your own trainable sign vocabulary.' },
    { property: 'og:type', content: 'website' }, { name: 'twitter:card', content: 'summary_large_image' },
  ] }),
  component: WelcomePage,
});
function WelcomePage() {
  return <div className="welcome-page min-h-screen">
    <header className="mx-auto flex h-20 max-w-[1440px] items-center justify-between gap-4 px-6 md:px-12 lg:px-16">
      <Brand />
      <div className="flex items-center gap-7"><span className="hidden items-center gap-2 text-xs text-muted-foreground sm:flex"><span className="size-1.5 rounded-full bg-success" /> A little more connection.</span><Button variant="outline" asChild className="bg-transparent"><Link to="/workspace">Open workspace <ArrowUpRight /></Link></Button></div>
    </header>
    <main>
      <section className="welcome-hero relative isolate overflow-hidden border-y">
        <img src={welcomeImage} width={1536} height={1024} fetchPriority="high" alt="Two hands expressing a gesture in a monochrome studio" className="welcome-photo absolute inset-0 -z-20 h-full w-full object-cover object-[65%_center]" />
        <div className="hero-scrim absolute inset-0 -z-10" />
        <div className="welcome-stage mx-auto flex max-w-[1440px] flex-col justify-center px-6 py-14 md:px-12 lg:px-16">
          <div className="reveal max-w-[580px]">
            <p className="mb-5 flex items-center gap-2.5 text-[11px] font-medium uppercase"><span className="h-px w-7 bg-success" /> A language beyond words</p>
            <h1 className="welcome-title font-medium">Sign Sense<span className="mt-4 block welcome-subtitle">Every gesture.<br /><span className="welcome-accent">A voice.</span></span></h1>
            <p className="mt-6 max-w-[350px] text-base leading-7 text-secondary-foreground">Your hands have something to say.<br />Turn your signs into words, and make<br className="hidden sm:block" /> space for a conversation.</p>
            <div className="mt-8 flex flex-wrap items-center gap-5"><Button size="lg" className="motion-cta h-12 px-6" asChild><Link to="/workspace">Let’s get started <ArrowRight className="ml-5" /></Link></Button><span className="flex items-center gap-1.5 text-xs text-muted-foreground"><ShieldCheck className="size-3.5" /> Your camera. Your control.</span></div>
          </div>
          <div className="reveal reveal-delay mt-8 flex items-center gap-3 text-xs text-muted-foreground"><span className="flex -space-x-1"><span className="grid size-7 place-items-center rounded-full border border-background bg-secondary"><Hand className="size-3.5" /></span><span className="grid size-7 place-items-center rounded-full border border-background bg-accent"><AudioLines className="size-3.5" /></span></span><span>Made for expression. Built for you.</span></div>
        </div>
        <div aria-hidden="true" className="gesture-focus"><span /><span /><span /><span /></div>
        <div className="expression-mark absolute bottom-6 right-6 hidden items-center gap-4 md:flex md:right-12"><VoiceWave /><span className="font-mono text-[10px] text-secondary-foreground">EXPRESSION, WITHOUT LIMITS</span></div>
      </section>
      <div className="expression-ribbon" aria-hidden="true"><div>{Array.from({length:4},(_,i)=><span key={i}>HANDS IN MOTION <span className="ribbon-star">✳</span> WORDS THAT CONNECT <span className="ribbon-star">✳</span> YOUR OWN LANGUAGE <span className="ribbon-star">✳</span></span>)}</div></div>
      <section className="mx-auto grid max-w-[1440px] gap-0 px-6 py-9 md:grid-cols-3 md:px-12 lg:px-16">
        {[{ icon:ScanLine,number:'01',title:'A gesture becomes a word',text:'Your trained signs, translated in real time.' },{icon:Fingerprint,number:'02',title:'A vocabulary that’s yours',text:'Teach a new sign. Make it personal.'},{icon:AudioLines,number:'03',title:'A word becomes a voice',text:'Bring your conversation to life.'}].map(({icon:Icon,number,title,text},i)=><Link key={number} to="/workspace" className={`welcome-feature group flex items-start gap-4 py-5 md:py-2 ${i ? 'border-t md:border-t-0 md:border-l md:pl-8' : 'md:pr-8'} ${i===1?'md:pr-8':''}`}><span className="feature-icon mt-1 grid size-10 shrink-0 place-items-center rounded-md border"><Icon className="size-5" strokeWidth={1.4}/></span><div className="min-w-0 flex-1"><p className="eyebrow mb-2">{number} / {number==='01'?'RECOGNIZE':number==='02'?'TEACH':'EXPRESS'}</p><h2 className="text-base font-medium">{title}</h2><p className="mt-1 text-xs leading-5 text-muted-foreground">{text}</p></div><ArrowUpRight className="mt-1 size-4 shrink-0 text-muted-foreground transition-transform group-hover:-translate-y-1 group-hover:translate-x-1"/></Link>)}
      </section>
    </main>
    <footer className="border-t"><div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-4 px-6 py-5 text-[11px] text-muted-foreground md:px-12 lg:px-16"><span>Sign Sense · A more connected world.</span><span className="flex items-center gap-2"><ShieldCheck className="size-3.5" /> Camera stays off until you’re ready.</span></div></footer>
  </div>;
}
