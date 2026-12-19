import {
  FieldValidation,
  useFieldValidation,
  type FieldIssue,
} from '@/components/ui/fieldValidation';
import { validateDraftForm } from './draftValidation';
import { t } from '@/lib/language';
import { GearFields } from './GearFields';
import { sizesFor, kindFrom } from './gearOptions';
import { useAuth } from '@/features/auth/AuthContext';
import { useApiGet } from '@/hooks/useApiGet';
import { readDetails } from './motorcycleFields';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Button } from '@/components/ui/Button';
import { MessengerChoices } from './MessengerChoices';
import { PhoneInput } from '@/components/ui/PhoneInput';
import { Input } from '@/components/ui/Input';
import { Select } from '@/components/ui/Select';
import { RequestError } from '@/components/ui/RequestError';
import { useBikeParts } from '@/hooks/useListings';
import { BrandField, MotorcycleSelectors, MotorcycleDetails } from './MotorcycleDetails';
import {
  TYPES,
  getConditionOptions,
  answerFor,
  draftQuestions,
  promptFor,
  type Step,
  type Question,
} from './draftSteps';
import type { DraftAnswer, DraftFields } from './listingDraft';

function Field({ name, children }: { name: string; children: React.ReactNode }) {
  return (
    <label className="grid gap-1.5 text-sm">
      <span>{name}</span>
      {children}
    </label>
  );
}

function DescriptionField({ value, onChange }: { value?: string; onChange?: () => void }) {
  const feedback = useFieldValidation('description');
  return (
    <>
      <textarea
        className="bg-secondary/50 focus:border-accent w-full rounded-lg border border-white/10 px-4 py-2.5 outline-none"
        {...feedback.attributes}
        name="description"
        required
        rows={4}
        maxLength={4000}
        defaultValue={value}
        onChange={onChange}
      />
      {feedback.message && (
        <span id={feedback.id} role="alert" className="text-sm text-red-400">
          {feedback.message}
        </span>
      )}
    </>
  );
}

export function DraftConversation({
  fields,
  step,
  onEdit,
  disabled,
}: {
  fields: DraftFields;
  step: Step;
  onEdit: (step: Question) => void;
  disabled: boolean;
}) {
  const parts = useBikeParts();
  const part = parts.data?.items.find((p) => p.id === fields.partId);
  const types = useApiGet('/api/v1/motorcycle-types');
  const categoryLabel = types.data?.items.find((t) => t.id === fields.category)?.label;
  const steps = draftQuestions(fields);
  const limit = steps.findIndex((s) => s === step);
  return (
    <div className="space-y-4">
      {(limit < 0 ? steps : steps.slice(0, limit)).map((q) => {
        const answer = answerFor(q, fields, part?.name, categoryLabel);
        if (!answer) return null;
        return (
          <div key={q} className="flex flex-col items-start gap-1.5">
            <p className="text-muted text-sm">{promptFor(q, fields)}</p>
            <button
              type="button"
              disabled={disabled}
              onClick={() => onEdit(q)}
              aria-label={t('Изменить ответ: ') + answer}
              className="bg-accent/10 hover:bg-accent/20 self-end rounded-xl rounded-br-sm px-3.5 py-2 text-left text-sm wrap-anywhere"
            >
              {answer}
              <span aria-hidden="true" className="text-muted ml-2">
                ✎
              </span>
            </button>
          </div>
        );
      })}
    </div>
  );
}

function PartField({ partId }: { partId?: string }) {
  const parts = useBikeParts();
  return (
    <>
      <Field name="Деталь">
        <Select
          required
          aria-label="Деталь"
          name="partId"
          defaultValue={partId ?? ''}
          options={[
            { value: '', label: parts.loading ? t('Загружаем детали…') : t('Выберите деталь') },
            ...(parts.data?.items ?? []).map((p) => ({ value: p.id, label: p.name })),
          ]}
        />
      </Field>
      {parts.error && (
        <RequestError message={t('Не удалось загрузить детали.')} retry={parts.retry} />
      )}
    </>
  );
}

function ChoiceGroup({
  label,
  name,
  choices,
  initial,
  onChange,
}: {
  label: string;
  name: string;
  choices: readonly (readonly [string, string])[];
  initial?: string;
  onChange?: (value: string) => void;
}) {
  return (
    <fieldset className="sm:col-span-2">
      <legend className="mb-2 text-sm">{label}</legend>
      <div className="flex gap-1 rounded-lg bg-black/25 p-1">
        {choices.map(([value, title]) => (
          <label
            key={value}
            className="text-muted has-checked:bg-accent relative flex flex-1 cursor-pointer items-center justify-center rounded-md px-1 py-2 text-sm has-checked:text-white has-focus-visible:outline"
          >
            <input
              className="sr-only"
              type="radio"
              name={name}
              value={value}
              defaultChecked={value === initial}
              onChange={() => onChange?.(value)}
            />
            {title}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

export function DraftQuestionForm({
  step,
  fields,
  onAnswer,
  textIssue,
  onTextChange,
  submitLabel = t('Сохранить и продолжить'),
}: {
  step: Question | 'edit';
  fields: DraftFields;
  onAnswer: (fields: DraftAnswer) => void;
  textIssue?: { path: string; message?: string };
  onTextChange?: () => void;
  submitLabel?: string;
}) {
  const { user } = useAuth();
  const formRef = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (!textIssue?.message) return;
    const field = formRef.current?.elements.namedItem(textIssue.path);
    if (!(field instanceof HTMLInputElement || field instanceof HTMLTextAreaElement)) return;
    const start = field.value.indexOf(textIssue.message);
    field.focus();
    if (start >= 0) field.setSelectionRange(start, start + textIssue.message.length);
  }, [textIssue]);

  const [localIssues, setLocalIssues] = useState<Record<string, FieldIssue>>({});
  const issues = textIssue?.message
    ? {
        ...localIssues,
        [textIssue.path]: {
          message: 'Замените нецензурное слово',
          detail: `«${textIssue.message}».`,
        },
      }
    : localIssues;

  function refresh() {
    if (!Object.keys(localIssues).length) return;
    // Allow conditional fields and custom selects to commit their new values first.
    requestAnimationFrame(() => {
      if (formRef.current) setLocalIssues(validateDraftForm(formRef.current).issues);
    });
  }
  const [messengers, setMessengers] = useState({
    allowTelegram: !!fields.allowTelegram,
    allowViber: !!fields.allowViber,
  });
  const [dealMode, setDealMode] = useState<string>(fields.dealMode ?? 'sale');
  const part = fields.type === 'part';
  const priced = !part || dealMode === 'sale';

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const result = validateDraftForm(event.currentTarget);
    setLocalIssues(result.issues);
    if (result.first) {
      result.first.focus();
      return;
    }
    const form = new FormData(event.currentTarget);
    const patch: Record<string, string | number | boolean | null> = {};
    const gear = fields.type === 'gear' && (step === 'description' || step === 'edit');
    for (const [key, value] of form) {
      if (key === 'gearSizes' || key.startsWith('moto.') || key.startsWith('group.')) continue;
      if (typeof value !== 'string') continue;
      const clean = value.trim();
      if (!clean) {
        if (
          gear &&
          (key === 'gearKind' ||
            key === 'gearGender' ||
            key === 'gearSubtype' ||
            key === 'gearSeason' ||
            key === 'gearMaterial') &&
          fields[key]
        )
          patch[key] = null;
        if (key === 'brand' && (part || gear) && fields.brand) patch.brand = null;
        if (['phone', 'contactName', 'publicEmail'].includes(key)) patch[key] = null;
        if (key === 'category' && fields.category) patch.category = null;
        continue;
      }
      patch[key] = ['year', 'price', 'mileageKm'].includes(key) ? Number(clean) : clean;
    }
    if (step === 'description') patch.descriptionReviewed = true;
    if (step === 'sale' || step === 'edit') Object.assign(patch, messengers);
    if (part && form.has('dealMode')) patch.negotiable = priced && form.has('negotiable');
    onAnswer(
      form.has('group.terms') || form.has('group.drive')
        ? { ...patch, motorcycle: readDetails(form, fields.motorcycle) }
        : gear
          ? {
              ...patch,
              gearSizes: sizesFor(kindFrom(String(form.get('gearKind') ?? ''))).filter((size) =>
                form.getAll('gearSizes').includes(size),
              ),
            }
          : patch,
    );
  }

  if (step === 'type')
    return (
      <div className="grid gap-2 sm:grid-cols-3">
        {(Object.keys(TYPES) as (keyof typeof TYPES)[]).map((type) => (
          <Button
            type="button"
            key={type}
            variant={type === fields.type ? 'primary' : 'secondary'}
            onClick={() => onAnswer({ type })}
          >
            {t(type === 'part' ? 'Деталь' : TYPES[type])}
          </Button>
        ))}
      </div>
    );

  const formView = (
    <form ref={formRef} noValidate onChange={refresh} onSubmit={submit} className="space-y-4">
      {fields.type === 'motorcycle' && (
        <p className="text-muted text-sm">{t('* Обязательные поля')}</p>
      )}
      {(step === 'specifics' || (step === 'edit' && fields.type !== 'gear')) &&
        (fields.type === 'part' ? (
          <div className="grid gap-3 sm:grid-cols-2">
            <PartField partId={fields.partId} />
            <BrandField fields={fields} />
            <ChoiceGroup
              label={t('Тип запчасти')}
              name="partKind"
              choices={[
                ['original', t('Оригинал')],
                ['aftermarket', 'Аналог'],
              ]}
              initial={fields.partKind}
            />
          </div>
        ) : (
          <>
            <div className="grid gap-3 sm:grid-cols-2">
              <MotorcycleSelectors fields={fields} />
              <Field name="Модель *">
                <Input name="model" required maxLength={120} defaultValue={fields.model} />
              </Field>
              <Field name={t('Год выпуска *')}>
                <Input
                  name="year"
                  type="number"
                  required
                  min={1800}
                  max={new Date().getUTCFullYear() + 1}
                  defaultValue={fields.year}
                />
              </Field>
              <Field name={t('Пробег *')}>
                <span className="relative">
                  <Input
                    name="mileageKm"
                    aria-label={t('Пробег, км')}
                    inputMode="numeric"
                    className="pr-12 tabular-nums"
                    required
                    type="number"
                    min={0}
                    max={9999999}
                    step={1}
                    defaultValue={fields.mileageKm ?? ''}
                  />
                  <span
                    aria-hidden="true"
                    className="text-muted pointer-events-none absolute top-0 right-4 flex h-11 items-center"
                  >
                    км
                  </span>
                </span>
              </Field>
            </div>
            <MotorcycleDetails fields={fields} section="specifics" />
          </>
        ))}
      {(step === 'description' || step === 'edit') && (
        <>
          {fields.type === 'gear' && (
            <div className="grid gap-3 sm:grid-cols-2">
              <GearFields fields={fields} requireKind={step === 'description'} />
            </div>
          )}
          <Field name={t('Название *')}>
            <Input
              onChange={textIssue?.path === 'title' ? onTextChange : undefined}
              name="title"
              required
              maxLength={160}
              defaultValue={fields.title}
            />
          </Field>

          <Field name={t('Описание *')}>
            <DescriptionField
              value={fields.description}
              onChange={textIssue?.path === 'description' ? onTextChange : undefined}
            />
          </Field>
        </>
      )}
      {(step === 'sale' || step === 'edit') && (
        <div className="grid gap-3 sm:grid-cols-2">
          {part && (
            <ChoiceGroup
              label={t('Способ сделки')}
              name="dealMode"
              choices={[
                ['sale', t('Продать')],
                ['exchange', t('Обмен')],
                ['free', t('Бесплатно')],
              ]}
              initial={fields.dealMode ?? 'sale'}
              onChange={setDealMode}
            />
          )}
          {priced && (
            <>
              <Field name={part ? t('Цена за 1 шт. *') : t('Цена *')}>
                <Input
                  name="price"
                  type="number"
                  min={0}
                  max={9999999999.99}
                  step="0.01"
                  required
                  defaultValue={
                    fields.dealMode && fields.dealMode !== 'sale' ? undefined : fields.price
                  }
                />
              </Field>
              <Field name="Валюта">
                <Select
                  aria-label="Валюта"
                  name="currency"
                  defaultValue={fields.currency ?? (fields.type === 'motorcycle' ? 'USD' : 'UAH')}
                  options={['UAH', 'EUR', 'USD'].map((value) => ({ value, label: value }))}
                />
              </Field>
            </>
          )}
          {(fields.type === 'motorcycle' || (part && priced)) && (
            <label className="bg-secondary/50 has-checked:border-accent/45 has-checked:bg-accent/5 flex min-h-11 cursor-pointer items-center justify-between gap-4 rounded-lg border border-white/10 px-4 py-2 text-sm font-medium hover:border-white/25 sm:col-span-2">
              {t('Возможен торг')}
              <input
                type="checkbox"
                role="switch"
                name={part ? 'negotiable' : 'moto.negotiable'}
                defaultChecked={part ? fields.negotiable : fields.motorcycle?.negotiable}
                className="peer sr-only"
              />
              <span
                aria-hidden="true"
                className="peer-checked:bg-accent peer-focus-visible:outline-accent relative h-6 w-11 shrink-0 rounded-full bg-white/20 peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 after:absolute after:top-1 after:left-1 after:size-4 after:rounded-full after:bg-white peer-checked:after:translate-x-5 motion-safe:transition-colors motion-safe:after:transition-transform"
              />
            </label>
          )}
          {part ? (
            <ChoiceGroup
              label={t('Состояние *')}
              name="condition"
              choices={getConditionOptions()
                .filter((o) => o.value !== 'for-parts' || fields.condition === 'for-parts')
                .map((o) => [o.value, o.label] as const)}
              initial={fields.condition ?? 'used'}
            />
          ) : (
            <Field name={t('Состояние')}>
              <Select
                aria-label={t('Состояние')}
                name="condition"
                defaultValue={fields.condition ?? 'used'}
                options={getConditionOptions()}
              />
            </Field>
          )}
          <Field name={t('Город')}>
            <Input
              name="city"
              required={fields.type !== 'motorcycle'}
              maxLength={120}
              defaultValue={fields.city ?? (step === 'sale' ? user?.city : '')}
            />
          </Field>
        </div>
      )}
      {fields.type === 'motorcycle' && (step === 'sale' || step === 'edit') && (
        <MotorcycleDetails fields={fields} section="sale" />
      )}
      {(step === 'sale' || step === 'edit') && (
        <fieldset className="grid gap-3 sm:grid-cols-2">
          <legend className="mb-2 font-semibold">{t('Контакты для покупателей')}</legend>
          <Field name={t('Контактное лицо')}>
            <Input
              name="contactName"
              maxLength={100}
              defaultValue={
                fields.contactName === undefined && step === 'sale'
                  ? (user?.contactName ?? user?.nickname)
                  : (fields.contactName ?? '')
              }
            />
          </Field>
          <Field
            name={
              messengers.allowTelegram || messengers.allowViber
                ? t('Телефон для связи *')
                : t('Телефон для звонков (необязательно)')
            }
          >
            <PhoneInput
              name="phone"
              required={messengers.allowTelegram || messengers.allowViber}
              defaultValue={
                fields.phone === undefined && step === 'sale'
                  ? (user?.phone ?? '')
                  : (fields.phone ?? '')
              }
            />
          </Field>
          <MessengerChoices value={messengers} onChange={setMessengers} />
          <Field name={t('Публичный email')}>
            <Input
              type="email"
              autoComplete="off"
              name="publicEmail"
              maxLength={254}
              defaultValue={fields.publicEmail ?? ''}
            />
          </Field>
        </fieldset>
      )}
      <Button type="submit">{submitLabel}</Button>
    </form>
  );
  return (
    <FieldValidation.Provider value={{ issues, refresh }}>{formView}</FieldValidation.Provider>
  );
}
