import { useEffect, useState } from 'react';
import { getAcademicTerms, saveAcademicTerm } from '../services/database';
import { arabicUserError, notifyError, notifyInfo } from '../services/notify';
import type { AcademicTerm } from '../types';

/**
 * إضافة الترم وتعديله وتفعيله من الإعدادات (أحمد، 2027-01-02).
 * صفحة اشتراكات الجامعة فيها اختيار الترم بس.
 */
export default function AcademicTermsSettingsCard() {
  const [terms, setTerms] = useState<AcademicTerm[]>([]);
  const [selectedTermId, setSelectedTermId] = useState('');
  const [form, setForm] = useState({ name: '', year: '' });
  const [busy, setBusy] = useState(false);

  const selectedTerm = terms.find((term) => term.id === selectedTermId);

  useEffect(() => {
    void (async () => {
      const loaded = await getAcademicTerms().catch(() => [] as AcademicTerm[]);
      setTerms(loaded);
      const current = loaded.find((term) => term.is_active) || loaded[loaded.length - 1];
      if (current) {
        setSelectedTermId(current.id);
        setForm({ name: current.name, year: current.academic_year });
      }
    })();
  }, []);

  const selectTerm = (termId: string) => {
    setSelectedTermId(termId);
    const term = terms.find((item) => item.id === termId);
    if (term) setForm({ name: term.name, year: term.academic_year });
  };

  const addTerm = async () => {
    const name = form.name.trim();
    const year = form.year.trim();
    if (!name || !year) {
      notifyError('اكتب اسم الترم والسنة الدراسية.');
      return;
    }
    setBusy(true);
    try {
      const term = await saveAcademicTerm({
        id: '',
        name,
        academic_year: year,
        is_active: false,
        sort_order: Math.max(0, ...terms.map((item) => item.sort_order || 0)) + 1,
      });
      setTerms([...terms.filter((item) => item.id !== term.id), term].sort((a, b) => a.sort_order - b.sort_order));
      setSelectedTermId(term.id);
      notifyInfo(`اتضاف ${name} ${year}.`);
    } catch (err) {
      notifyError(arabicUserError(err, 'مش قادر أضيف الترم. حاول تاني.'));
    } finally {
      setBusy(false);
    }
  };

  const renameTerm = async () => {
    if (!selectedTerm) return;
    const name = form.name.trim() || selectedTerm.name;
    const year = form.year.trim() || selectedTerm.academic_year;
    setBusy(true);
    try {
      const saved = await saveAcademicTerm({ ...selectedTerm, name, academic_year: year });
      setTerms(terms.map((term) => (term.id === saved.id ? saved : term)));
      notifyInfo('اتحفظ اسم الترم.');
    } catch (err) {
      notifyError(arabicUserError(err, 'مش قادر أعدل الترم. حاول تاني.'));
    } finally {
      setBusy(false);
    }
  };

  const activateTerm = async () => {
    if (!selectedTerm || selectedTerm.is_active) return;
    setBusy(true);
    try {
      const updated: AcademicTerm[] = [];
      for (const term of terms) {
        updated.push(await saveAcademicTerm({ ...term, is_active: term.id === selectedTerm.id }));
      }
      setTerms(updated.sort((a, b) => a.sort_order - b.sort_order));
      notifyInfo(`بقى ${selectedTerm.name} هو الترم الحالي.`);
    } catch (err) {
      notifyError(arabicUserError(err, 'مش قادر أفعّل الترم. حاول تاني.'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="p-4 rounded-xl bg-canvas border border-line/70 space-y-3">
      <h3 className="text-xs font-bold text-slate-700">الترم</h3>
      <div className="flex flex-wrap items-end gap-2">
        <div>
          <label className="block text-2xs font-bold text-slate-500 mb-1" htmlFor="settings-academic-term">الترم</label>
          <select
            id="settings-academic-term"
            value={selectedTermId}
            onChange={(e) => selectTerm(e.target.value)}
            className="min-h-10 px-3 bg-white border border-line rounded-xl text-xs font-bold outline-none"
          >
            {terms.map((term) => (
              <option key={term.id} value={term.id}>
                {term.name} · {term.academic_year}{term.is_active ? ' (الحالي)' : ''}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="block text-2xs font-bold text-slate-500 mb-1" htmlFor="settings-term-name">اسم الترم</label>
          <input
            id="settings-term-name"
            value={form.name}
            onChange={(e) => setForm({ ...form, name: e.target.value })}
            className="min-h-10 px-3 bg-white border border-line rounded-xl text-xs font-bold outline-none"
          />
        </div>
        <div>
          <label className="block text-2xs font-bold text-slate-500 mb-1" htmlFor="settings-term-year">السنة الدراسية</label>
          <input
            id="settings-term-year"
            value={form.year}
            onChange={(e) => setForm({ ...form, year: e.target.value })}
            className="min-h-10 px-3 bg-white border border-line rounded-xl text-xs font-bold outline-none"
            dir="ltr"
          />
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => void addTerm()}
          disabled={busy}
          className="min-h-10 px-4 bg-brand-700 hover:bg-brand-800 text-white rounded-xl text-xs font-bold disabled:opacity-60"
        >
          إضافة ترم جديد
        </button>
        <button
          type="button"
          onClick={() => void renameTerm()}
          disabled={busy || !selectedTerm}
          className="min-h-10 px-4 bg-white hover:bg-canvas text-ink rounded-xl text-xs font-bold border border-line disabled:opacity-60"
        >
          حفظ كتعديل للترم الحالي
        </button>
        {selectedTerm && !selectedTerm.is_active && (
          <button
            type="button"
            onClick={() => void activateTerm()}
            disabled={busy}
            className="min-h-10 px-4 bg-white hover:bg-canvas text-ink rounded-xl text-xs font-bold border border-line disabled:opacity-60"
          >
            خليه الترم الحالي
          </button>
        )}
      </div>
    </div>
  );
}
