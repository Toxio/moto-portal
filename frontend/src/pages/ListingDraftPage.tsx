import { ExchangeBadge } from '@/features/listings/ExchangeBadge';
import { useLanguage } from '@/hooks/useLanguage';
import { t } from '@/lib/language';
import { ListingPhoto } from '@/features/listings/ListingPhoto';
import { GearSummary } from '@/features/listings/GearFields';
import { MotorcycleSummary } from '@/features/listings/MotorcycleDetails';
import { useEffect, useRef, useState } from 'react';
import { Helmet } from 'react-helmet-async';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { AccountRequired } from '@/features/auth/AccountRequired';
import { useAuth } from '@/features/auth/AuthContext';
import { Button } from '@/components/ui/Button';
import { ApiError } from '@/lib/api';
import { formatMileage, listingPrice } from '@/lib/utils';
import {
  draftError,
  listingDraftApi,
  type DraftAnswer,
  type ListingDraft,
} from '@/features/listings/listingDraft';
import {
  answerFor,
  draftQuestions,
  promptFor,
  TYPES,
  type Step,
} from '@/features/listings/draftSteps';
import { DraftConversation, DraftQuestionForm } from '@/features/listings/DraftQuestions';
import { DraftAi } from '@/features/listings/ListingAi';
import { DraftPhotos } from '@/features/listings/DraftPhotos';

export default function ListingDraftPage() {
  useLanguage();
  const { user } = useAuth();
  const [params, setParams] = useSearchParams();
  const id = params.get('draft');
  const typeParam = params.get('type');
  const requestedType =
    typeParam && Object.hasOwn(TYPES, typeParam) ? (typeParam as keyof typeof TYPES) : undefined;
  if (!id && !requestedType)
    return (
      <div className="mx-auto w-full max-w-3xl px-4 py-8">
        <Helmet>
          <title>{t('Новое объявление — La Moto')}</title>
        </Helmet>
        <h1 className="mb-6 text-3xl font-bold">{t('Новое объявление')}</h1>
        <fieldset className="glass-panel rounded-xl p-4 sm:p-6">
          <legend className="px-1 text-xl font-semibold">{promptFor('type', {})}</legend>
          <DraftQuestionForm
            step="type"
            fields={{}}
            onAnswer={({ type }) => {
              if (type) setParams({ type });
            }}
          />
        </fieldset>
      </div>
    );
  return (
    <AccountRequired
      message={t('Войдите, чтобы создать объявление или продолжить сохранённый черновик.')}
    >
      {user && (
        <ListingDraftEditor
          key={user.id + ':' + (id ?? requestedType)}
          id={id}
          requestedType={requestedType}
        />
      )}
    </AccountRequired>
  );
}

function ListingDraftEditor({
  id,
  requestedType,
}: {
  id: string | null;
  requestedType?: keyof typeof TYPES;
}) {
  const [, setParams] = useSearchParams();
  const navigate = useNavigate();
  const language = useLanguage();
  const [reviewPhotos, setReviewPhotos] = useState(false);
  const [formRevision, setFormRevision] = useState(0);
  const [draft, setDraft] = useState<ListingDraft | null>(null);
  const [step, setStep] = useState<Step | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [error, setError] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  const [confirmCancel, setConfirmCancel] = useState(false);
  const locked = useRef(false);
  const currentMessage = useRef<{ key: string; id: string } | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    listingDraftApi
      .open(id, controller.signal, requestedType)
      .then((result) => {
        if (controller.signal.aborted) return;
        if (result.status === 'published' && result.listingId) {
          navigate('/listings/' + encodeURIComponent(result.listingId), { replace: true });
          return;
        }
        if (!id) {
          setParams({ draft: result.id }, { replace: true });
          return;
        }
        setDraft(result);
        setStep(null);
        setConfirmCancel(false);
        setError(null);
      })
      .catch((reason: unknown) => {
        if (!controller.signal.aborted) setError(reason);
      });
    return () => controller.abort();
  }, [requestedType, id, attempt, navigate, setParams]);

  const visibleDraft = draft?.id === id ? draft : null;
  const closed = visibleDraft?.status === 'cancelled';
  const conflict = error instanceof ApiError && error.status === 409;
  const textIssue =
    error instanceof ApiError && error.code === 'LISTING_PROFANITY' ? error.fields[0] : undefined;
  const missing = !visibleDraft && error instanceof ApiError && error.status === 404;
  function reload() {
    setDraft(null);
    setError(null);
    setAttempt((n) => n + 1);
  }
  async function run(action: () => Promise<void>) {
    if (locked.current) return;
    locked.current = true;
    setBusy(true);
    setError(null);
    try {
      await action();
    } catch (reason) {
      if (reason instanceof ApiError && reason.code === 'LISTING_PROFANITY') setStep('description');
      setError(reason);
    } finally {
      locked.current = false;
      setBusy(false);
    }
  }
  function answer(fields: DraftAnswer, fromSuggestions = false) {
    if (!visibleDraft) return;
    const key = JSON.stringify([visibleDraft.id, visibleDraft.version, fields]);
    if (key !== currentMessage.current?.key)
      currentMessage.current = { key, id: crypto.randomUUID() };
    const messageId = currentMessage.current.id;
    void run(async () => {
      let result: ListingDraft;
      try {
        result = await listingDraftApi.answer(visibleDraft, messageId, fields);
      } catch (reason) {
        if (fields.type && reason instanceof ApiError && reason.code === 'DRAFT_TYPE_EXISTS') {
          setParams({ type: fields.type }, { replace: true });
          return;
        }
        throw reason;
      }
      setDraft(result);
      setReviewPhotos(false);
      if (fromSuggestions) setFormRevision((n) => n + 1);
      setStep(null);
    });
  }
  function publish() {
    if (!visibleDraft) return;
    void run(async () => {
      const { listingId } = await listingDraftApi.publish(visibleDraft);
      navigate('/listings/' + encodeURIComponent(listingId), { replace: true });
    });
  }
  function cancel() {
    if (!visibleDraft) return;
    void run(async () => {
      await listingDraftApi.cancel(visibleDraft);
      navigate('/listings', { replace: true });
    });
  }
  const fields = visibleDraft?.fields ?? {};
  const unanswered = draftQuestions(fields).find((q) => !answerFor(q, fields));
  const hasPhotos = Boolean(
    visibleDraft?.media.length && visibleDraft.media.every((p) => p.status === 'ready'),
  );
  const aiEnabled = import.meta.env.VITE_AI_DRAFT_ENABLED === 'true';
  const starting =
    aiEnabled &&
    !!fields.type &&
    visibleDraft?.messages.every((m) => Object.keys(m.fields).every((k) => k === 'type'));
  const activeStep =
    step ?? (starting ? 'photos' : unanswered) ?? (hasPhotos ? 'preview' : 'photos');
  const showPhotos = reviewPhotos || activeStep === 'photos';
  return (
    <>
      <Helmet>
        <title>{t('Новое объявление — La Moto')}</title>
      </Helmet>
      <div className="mx-auto w-full max-w-3xl px-4 py-8">
        <Link to="/listings" className="text-accent text-sm hover:underline">
          {t('← Все объявления')}
        </Link>
        <h1 className="mt-4 mb-6 text-3xl font-bold">{t('Новое объявление')}</h1>
        <section className="glass-panel space-y-5 rounded-xl p-4 sm:p-6" aria-busy={busy}>
          {!error && !visibleDraft && <p role="status">{t('Открываем черновик…')}</p>}
          {closed && (
            <div className="space-y-3">
              <p>{t('Этот черновик отменён.')}</p>
              <Button onClick={() => setParams({}, { replace: true })}>{t('Начать заново')}</Button>
            </div>
          )}
          {visibleDraft && !closed && (
            <>
              <DraftConversation
                fields={fields}
                step={activeStep}
                onEdit={(next) => {
                  setReviewPhotos(false);
                  setStep(next);
                }}
                disabled={busy || conflict}
              />
              {aiEnabled && !showPhotos && activeStep !== 'preview' && (
                <button
                  type="button"
                  className="text-accent text-sm hover:underline"
                  disabled={busy || conflict}
                  onClick={() => setReviewPhotos(true)}
                >
                  {t('← Фото и подсказки')}
                </button>
              )}
              <fieldset disabled={busy || conflict} className="min-w-0 space-y-4">
                <legend className="mb-3 text-xl font-semibold">
                  {promptFor(showPhotos ? 'photos' : activeStep, fields)}
                </legend>
                {activeStep === 'preview' ? (
                  <>
                    <div className="bg-secondary/50 overflow-hidden rounded-lg border border-white/10">
                      {visibleDraft.media[0] && (
                        <ListingPhoto
                          src={visibleDraft.media[0].imageUrl}
                          alt={t('Обложка объявления')}
                        />
                      )}
                      <div className="space-y-1 p-4">
                        <h2 className="text-xl font-semibold wrap-anywhere">{fields.title}</h2>
                        <p className="text-accent flex flex-wrap items-center gap-x-2 gap-y-1 font-semibold">
                          <span>{listingPrice(fields)}</span>
                          <ExchangeBadge listing={fields} />
                        </p>
                        <p className="text-muted text-sm">{fields.city}</p>
                        {fields.contactName && (
                          <p className="text-sm wrap-anywhere">
                            {t('Контактное лицо')} · {fields.contactName}
                          </p>
                        )}
                        {fields.publicEmail && (
                          <p className="text-sm wrap-anywhere">
                            {t('Публичный email')} · {fields.publicEmail}
                          </p>
                        )}
                        {fields.phone && (
                          <p className="text-sm">
                            {t('Телефон')} · {fields.phone}
                          </p>
                        )}
                        {fields.type === 'motorcycle' && fields.mileageKm != null && (
                          <p className="text-muted text-sm">
                            {t('Пробег ')}
                            {formatMileage(fields.mileageKm)}
                          </p>
                        )}
                        {fields.type === 'gear' && <GearSummary fields={fields} />}
                        <MotorcycleSummary details={fields.motorcycle} />
                        <p className="mt-3 text-sm wrap-anywhere whitespace-pre-line">
                          {fields.description}
                        </p>
                      </div>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <Button onClick={publish}>{t('Опубликовать')}</Button>
                      <Button variant="secondary" onClick={() => setStep('photos')}>
                        {t('Изменить фото')}
                      </Button>
                    </div>
                  </>
                ) : activeStep !== 'photos' ? (
                  <div hidden={reviewPhotos}>
                    <DraftQuestionForm
                      key={activeStep + ':' + formRevision}
                      step={activeStep}
                      fields={fields}
                      textIssue={textIssue}
                      onTextChange={() => setError(null)}
                      onAnswer={answer}
                    />
                  </div>
                ) : null}
                <div hidden={!showPhotos} className="space-y-4">
                  {showPhotos && (
                    <DraftPhotos
                      draft={visibleDraft}
                      run={run}
                      onUpdate={(next) => {
                        setDraft(next);
                        if (!reviewPhotos) setStep('photos');
                      }}
                      onPreview={
                        !unanswered
                          ? () => {
                              setReviewPhotos(false);
                              setStep('preview');
                            }
                          : undefined
                      }
                    />
                  )}
                  {aiEnabled && (
                    <DraftAi
                      key={[language, fields.type, visibleDraft.media[0]?.id].join(':')}
                      draft={visibleDraft}
                      disabled={busy || conflict}
                      onApply={(values) => answer(values, true)}
                    />
                  )}
                  {showPhotos && (unanswered || reviewPhotos) && (
                    <Button
                      variant="secondary"
                      onClick={() => {
                        if (reviewPhotos) setReviewPhotos(false);
                        else if (unanswered) setStep(unanswered);
                      }}
                    >
                      {reviewPhotos ? t('Вернуться к заполнению') : t('Продолжить вручную')}
                    </Button>
                  )}
                </div>
              </fieldset>
            </>
          )}
          {error != null && !textIssue && (
            <div role="alert" className="space-y-2">
              <p className="text-sm text-red-300">{draftError(error)}</p>
              {missing && (
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => setParams({}, { replace: true })}
                >
                  {t('Открыть свой черновик')}
                </Button>
              )}
              {(conflict || (!visibleDraft && !missing)) && (
                <Button size="sm" variant="secondary" onClick={reload}>
                  {conflict ? t('Загрузить актуальную версию') : t('Повторить')}
                </Button>
              )}
            </div>
          )}
          {visibleDraft && !closed && (
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/10 pt-3">
              <span className="text-muted text-xs" role="status">
                {busy ? t('Сохраняем…') : t('Ответы сохранены в черновике')}
              </span>
              {confirmCancel ? (
                <div className="flex flex-wrap items-center gap-2 text-sm">
                  {t('Отменить черновик?')}
                  <Button size="sm" variant="secondary" disabled={busy} onClick={cancel}>
                    {t('Да, отменить')}
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    disabled={busy}
                    onClick={() => setConfirmCancel(false)}
                  >
                    {t('Оставить')}
                  </Button>
                </div>
              ) : (
                <Button
                  size="sm"
                  variant="ghost"
                  disabled={busy}
                  onClick={() => setConfirmCancel(true)}
                >
                  {t('Отменить черновик')}
                </Button>
              )}
            </div>
          )}
        </section>
      </div>
    </>
  );
}
