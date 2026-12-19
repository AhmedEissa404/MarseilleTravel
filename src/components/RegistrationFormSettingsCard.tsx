import { useEffect, useState } from 'react';
import { fetchRegistrationFormLink, saveRegistrationFormLink } from '../services/registrationForm';
import { normalizeRegisterFormUrl } from '../utils/registerForm';
import StudentRegistrationLink from './StudentRegistrationLink';

export default function RegistrationFormSettingsCard() {
  const [value, setValue] = useState('');
  const [feedback, setFeedback] = useState('');
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    fetchRegistrationFormLink().then((link) => setValue(link.rawUrl));
  }, []);
  const save = async () => {
    if (!normalizeRegisterFormUrl(value)) { setFeedback('لينك غير صحيح'); return; }
    setSaving(true);
    const ok = await saveRegistrationFormLink(value);
    setSaving(false);
    setFeedback(ok ? 'تم الحفظ' : 'تعذر الحفظ');
  };
  return (
    <div className="p-4 rounded-xl bg-canvas border border-line/70 space-y-3">
      <StudentRegistrationLink />
      <label htmlFor="registration-form-url" className="block text-xs font-bold text-slate-700 mb-1">
        لينك فورم الاشتراك
      </label>
      <div className="flex flex-wrap items-center gap-2">
        <input
          id="registration-form-url"
          type="url"
          dir="ltr"
          value={value}
          onChange={(e) => { setValue(e.target.value); setFeedback(''); }}
          className="min-w-0 flex-1 px-3 py-2 text-sm bg-white border border-slate-300 rounded-xl focus:ring-2 focus:border-slate-300/30 outline-hidden font-bold"
        />
        <button
          type="button"
          onClick={save}
          disabled={saving}
          className="rounded-xl bg-brand-800 px-4 py-2 text-xs font-bold text-white shadow-card transition hover:bg-brand-800 disabled:opacity-60 cursor-pointer"
        >
          حفظ
        </button>
        {feedback && <span className="text-xs font-bold text-slate-600">{feedback}</span>}
      </div>
    </div>
  );
}
