import { Check } from 'lucide-react';

/** Available username + check, small and muted; taken text is not bold. */
export default function UsernameAvailability({
  username,
  state,
}: {
  username: string;
  state: 'idle' | 'checking' | 'available' | 'taken' | 'unknown';
}) {
  if (state === 'available') {
    return (
      <p className="mt-1.5 flex items-center gap-1 text-xs font-normal text-muted" dir="ltr">
        <span>{username.trim()}</span>
        <Check className="h-3.5 w-3.5 text-emerald-600" strokeWidth={2.5} aria-label="متاح" />
      </p>
    );
  }
  if (state === 'taken') {
    return (
      <p className="mt-1.5 text-xs font-normal text-danger-700" role="alert">
        الاسم ده موجود بالفعل.
      </p>
    );
  }
  return null;
}
