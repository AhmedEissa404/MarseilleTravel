-- ============================================================================
-- Marseille Travel — منع تكرار نفس اللوحة على سيارتين
--
-- بيعمل حاجة واحدة بس: فهرس فريد على رقم اللوحة في جدول vehicles، فقاعدة
-- البيانات نفسها ترفض سيارة تانية بنفس اللوحة (حتى لو اتكتبت بمسافات أو شرطات
-- مختلفة). التطبيق بيمنع نفس الشيء قبل الحفظ، والفهرس ده خط دفاع تاني.
--
-- مفيش أي بيانات بتتمسح أو تتعدّل. اللوحات الفاضية ما بتتحسبش.
--
-- لو فيه لوحات مكررة عندك بالفعل، الفهرس ما بيتعملش: الملف بيطبع قائمة
-- بالمكرر (ظاهرة في تبويب Messages) ويكمل من غير ما يغيّر حاجة. صلّح
-- السيارات المكررة من التطبيق وشغّل الملف تاني.
--
-- لو حصلت مشكلة وعايز تشيله: شغّل السطر اللي في آخر الملف.
--
-- الصق الملف كله في Supabase → SQL Editor → New query → Run.
-- ============================================================================

-- (اختياري) شوف المكرر قبل ما تشغّل الباقي:
-- select lower(regexp_replace(plate_number, '[\s\-_.]', '', 'g')) as plate,
--        count(*) as cars, string_agg(name, ' | ') as names
-- from vehicles
-- where btrim(coalesce(plate_number, '')) <> ''
-- group by 1 having count(*) > 1;

do $$
declare
  dup_count integer;
begin
  select count(*) into dup_count from (
    select 1
    from vehicles
    where btrim(coalesce(plate_number, '')) <> ''
    group by lower(regexp_replace(plate_number, '[\s\-_.]', '', 'g'))
    having count(*) > 1
  ) d;

  if dup_count > 0 then
    raise notice 'مش هعمل الفهرس: فيه % لوحة مكررة. صلّحها من التطبيق وشغّل الملف تاني.', dup_count;
  else
    create unique index if not exists vehicles_plate_unique
      on vehicles (lower(regexp_replace(plate_number, '[\s\-_.]', '', 'g')))
      where btrim(coalesce(plate_number, '')) <> '';
    raise notice 'تم: الفهرس vehicles_plate_unique اتعمل.';
  end if;
end $$;

-- للتراجع (لو احتجته):
-- drop index if exists vehicles_plate_unique;
