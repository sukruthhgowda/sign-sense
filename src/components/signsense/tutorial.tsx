import { useState } from "react";
import { ArrowRight, CirclePlay } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";

export function Tutorial({ busy }: { busy: boolean }) {
  const [open, setOpen] = useState(true);
  const [failed, setFailed] = useState(false);
  const [ended, setEnded] = useState(false);
  function toggle(value: boolean) {
    setOpen(value);
    if (value) {
      setFailed(false);
      setEnded(false);
    }
  }
  return (
    <Dialog open={open} onOpenChange={toggle}>
      <DialogTrigger asChild>
        <Button variant="outline" size="sm" disabled={busy}>
          <CirclePlay />
          How to use
        </Button>
      </DialogTrigger>
      <DialogContent className="w-[94vw] max-w-3xl max-h-[94dvh] overflow-y-auto gap-4 rounded-2xl p-4 sm:p-6">
        <div className="pr-6">
          <p className="eyebrow mb-2">Sign Sense · 10 second guide</p>
          <DialogTitle className="text-2xl">Before you sign</DialogTitle>
          <DialogDescription className="mt-2">
            Keep your hands inside the frame and make each gesture steady and distinct.
          </DialogDescription>
        </div>
        {failed ? (
          <p role="status">The video couldn’t load. You can still continue to the workspace.</p>
        ) : (
          open && (
            <video
              className="aspect-video w-full max-h-[54dvh] rounded-xl bg-black object-contain"
              aria-label="How to sign on camera"
              controls
              playsInline
              autoPlay
              onError={() => setFailed(true)}
              onEnded={() => setEnded(true)}
              onPlay={() => setEnded(false)}
              src="/sign-sense-guide.mp4"
            >
              <track
                kind="captions"
                srcLang="en"
                label="English"
                src="/sign-sense-guide.vtt"
                default
              />
            </video>
          )
        )}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <span className="text-xs text-muted-foreground">
            {!ended && !failed
              ? "Press play if the video doesn’t start."
              : "Use “How to use” to watch again."}
          </span>
          <Button onClick={() => toggle(false)}>
            {ended || failed ? "Continue" : "Skip tutorial"}
            <ArrowRight />
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
