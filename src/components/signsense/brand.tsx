import { Hand } from 'lucide-react';
import { Link } from '@tanstack/react-router';
export function Brand() {
  return <Link to="/" className="flex items-center gap-2.5 text-xl font-bold" aria-label="Sign Sense home"><span className="grid size-9 place-items-center rounded-md bg-primary text-primary-foreground"><Hand className="size-5" strokeWidth={1.7}/></span><span>Sign Sense</span></Link>;
}
