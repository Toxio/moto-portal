import { t, locale } from '@/lib/language';
import { useCallback, useEffect, useRef, useState } from 'react';
import { GAME_H, GAME_W, HUD_H, START_SPEED } from './constants';
import { MotoGameEngine } from './engine';
import { loadSprites } from './sprites';
import type { InputState } from './types';
import riderRideUrl from './assets/sprites/rider-ride.png';
import { RideMusic } from './rideMusic';
import { RideCover } from './RideCover';
import { BonusIcon } from './BonusIcon';

const KEY_MAP: Record<string, keyof InputState> = {
  ArrowUp: 'left',
  ArrowLeft: 'wheelie',
  KeyA: 'left',
  ArrowDown: 'right',
  ArrowRight: 'right',
  KeyD: 'right',
  KeyW: 'wheelie',
  Space: 'jump',
};

function readAudioPreference(key: string) {
  try {
    return localStorage.getItem(key) !== 'off';
  } catch {
    return true;
  }
}

function saveAudioPreference(key: string, enabled: boolean) {
  try {
    localStorage.setItem(key, enabled ? 'on' : 'off');
  } catch {
    // The switches still work for this ride when storage is unavailable.
  }
}

export function MotoRideGame() {
  const [ready, setReady] = useState(false);
  const [panel, setPanel] = useState<ReturnType<MotoGameEngine['getPanelState']>>({
    speed: Math.round(START_SPEED * 0.48),
    balance: 0,
    bank: 0,
    status: 'title',
    score: 0,
    distance: '0.0',
    time: 0,
    lives: 3,
    multiplier: 1,
    highScore: 0,
    message: '',
  });
  const arenaRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const engineRef = useRef<MotoGameEngine | null>(null);
  const shellRef = useRef<HTMLDivElement>(null);

  const audioRef = useRef<RideMusic | null>(null);
  const [musicEnabled, setMusicEnabled] = useState(() => readAudioPreference('la-moto-ride-music'));
  const [effectsEnabled, setEffectsEnabled] = useState(() =>
    readAudioPreference('la-moto-ride-effects'),
  );
  const effectsEnabledRef = useRef(effectsEnabled);
  const musicEnabledRef = useRef(musicEnabled);

  // Start playback inside the same user gesture that starts or resumes the ride.
  const changeRide = useCallback((action: 'tapStart' | 'togglePause' | 'pause') => {
    const engine = engineRef.current;
    const audio = audioRef.current;
    if (!engine) return;
    const previous = engine.getPanelState().status;
    engine[action]();
    const next = engine.getPanelState();
    if (previous === next.status) return;
    setPanel(next);
    if (next.status === 'playing') {
      if (previous !== 'paused') audio?.pause(true);
      if (musicEnabledRef.current) void audio?.play();
      else if (effectsEnabledRef.current) void audio?.unlock().catch(() => {});
    } else {
      audio?.pause();
    }
  }, []);

  function toggleMusic() {
    const enabled = !musicEnabled;
    setMusicEnabled(enabled);
    musicEnabledRef.current = enabled;
    if (enabled && engineRef.current?.getPanelState().status === 'playing')
      void audioRef.current?.play();
    else audioRef.current?.pause();
    saveAudioPreference('la-moto-ride-music', enabled);
  }

  function toggleEffects() {
    const enabled = !effectsEnabled;
    setEffectsEnabled(enabled);
    effectsEnabledRef.current = enabled;
    if (enabled && engineRef.current?.getPanelState().status === 'playing') {
      void audioRef.current?.unlock().catch(() => {});
    }
    saveAudioPreference('la-moto-ride-effects', enabled);
  }

  useEffect(() => {
    const canvas = canvasRef.current;
    const shell = shellRef.current;
    if (!canvas || !shell) return;
    const audio = new RideMusic();
    audioRef.current = audio;

    let engine: MotoGameEngine | null = null;
    let cancelled = false;
    const cleanups: Array<() => void> = [];

    const boot = async () => {
      await Promise.all([
        loadSprites(),
        document.fonts.load('16px "Pixel Ultima"', t('Счёт Вилли ЁЇЄҐ 0123456789')).catch(() => []),
        document.fonts.load('700 32px "Pixel Ultima"', t('СЧЁТ ВИЛЛИ')).catch(() => []),
      ]);
      if (cancelled || !canvasRef.current || !shellRef.current) return;

      engine = new MotoGameEngine(canvas, (sound) => {
        if (effectsEnabledRef.current) audio.effect(sound);
      });
      engineRef.current = engine;
      setPanel(engine.getPanelState());
      engine.start();
      setReady(true);
      const panelTimer = window.setInterval(() => {
        if (!engine) return;
        const next = engine.getPanelState();
        setPanel(next);
        if (next.status === 'over') audio.pause(true);
      }, 100);

      const fit = () => {
        const maxW = Math.min(1100, Math.max(1, shell.clientWidth - 2));
        const scale = maxW / GAME_W;
        if (arenaRef.current) arenaRef.current.style.width = `${Math.floor(GAME_W * scale)}px`;
        canvas.style.width = `${Math.floor(GAME_W * scale)}px`;
        canvas.style.height = `${Math.floor((GAME_H - HUD_H) * scale)}px`;
      };
      fit();
      const ro = new ResizeObserver(fit);
      ro.observe(shell);

      const onDown = (e: KeyboardEvent) => {
        if (!engine) return;
        if ((e.target as HTMLElement)?.closest('input, textarea, select')) return;
        if (e.code === 'Space' && (e.target as HTMLElement)?.closest('button')) return;
        if (KEY_MAP[e.code]) e.preventDefault();
        if (e.code === 'KeyP' || e.code === 'Escape') {
          e.preventDefault();
          if (!e.repeat) changeRide('togglePause');
          return;
        }
        const key = KEY_MAP[e.code];
        if (!key || e.repeat) return;
        if (e.code === 'Space') changeRide('tapStart');
        engine.setInput({ [key]: true }, e.code);
      };
      const onUp = (e: KeyboardEvent) => {
        const key = KEY_MAP[e.code];
        if (key) engine?.setInput({ [key]: false }, e.code);
      };
      const onHide = () => {
        if (document.hidden) changeRide('pause');
      };

      const onBlur = () => changeRide('pause');
      window.addEventListener('blur', onBlur);
      window.addEventListener('keydown', onDown, { passive: false });
      window.addEventListener('keyup', onUp);
      document.addEventListener('visibilitychange', onHide);

      cleanups.push(() => {
        window.clearInterval(panelTimer);
        engine?.destroy();
        engineRef.current = null;
        ro.disconnect();
        window.removeEventListener('blur', onBlur);
        window.removeEventListener('keydown', onDown);
        window.removeEventListener('keyup', onUp);
        document.removeEventListener('visibilitychange', onHide);
      });
    };

    void boot();

    return () => {
      cancelled = true;
      audio.dispose();
      audioRef.current = null;
      cleanups.forEach((fn) => fn());
    };
  }, [changeRide]);

  const hold = (key: keyof InputState, pressed: boolean) => {
    engineRef.current?.setInput({ [key]: pressed });
  };

  return (
    <div ref={shellRef} className="flex w-full flex-col items-center">
      <div
        ref={arenaRef}
        className="game-arena w-full overflow-hidden rounded-xl border border-white/15 bg-[#0d1018] shadow-[0_24px_100px_#0009]"
      >
        <div className="game-hud" aria-label={t('Статистика заезда')}>
          <div>
            <span>{t('СЧЁТ')}</span>
            <strong>{String(panel.score).padStart(7, '0')}</strong>
          </div>
          <div>
            <span>{t('ПУТЬ')}</span>
            <strong>
              {panel.distance}
              <small> км</small>
            </strong>
          </div>
          <div>
            <span>{t('ВРЕМЯ')}</span>
            <strong>
              {String(panel.time).padStart(2, '0')}
              <small> с</small>
            </strong>
          </div>
          <div>
            <span>{t('ЖИЗНИ')}</span>
            <strong
              aria-label={
                locale === 'uk' ? `${panel.lives} із 3 життів` : `${panel.lives} из 3 жизней`
              }
              className="game-hearts"
            >
              {Array.from({ length: 3 }, (_, i) => (
                <BonusIcon key={i} kind="heart" className={i < panel.lives ? 'is-alive' : ''} />
              ))}
            </strong>
          </div>
          <div>
            <span>БОНУС</span>
            <strong className="game-multiplier">×{panel.multiplier}</strong>
          </div>
        </div>
        <div className="relative">
          <canvas
            ref={canvasRef}
            className="block bg-black"
            style={{ imageRendering: 'pixelated', width: '100%', maxWidth: '100%' }}
            width={GAME_W}
            height={GAME_H - HUD_H}
            tabIndex={0}
            onClick={() => {
              canvasRef.current?.focus();
              changeRide('tapStart');
            }}
            aria-label={t(
              'La Moto Ride. Пробел — старт и прыжок. Стрелка вверх — на полосу выше, вниз — на полосу ниже. Удерживайте W или стрелку влево для вилли. P — пауза.',
            )}
          />
          {panel.status !== 'playing' && (
            <div className={panel.status === 'title' ? 'game-title-screen' : 'game-overlay'}>
              {panel.status === 'title' && <RideCover />}
              <div className={panel.status === 'title' ? 'game-title-menu' : 'game-dialog'}>
                <h2>
                  {panel.status === 'title' ? (
                    <>
                      LA MOTO <span>RIDE</span>
                    </>
                  ) : panel.status === 'paused' ? (
                    'ПАУЗА'
                  ) : panel.score > 0 && panel.score >= panel.highScore ? (
                    t('НОВЫЙ РЕКОРД!')
                  ) : (
                    t('ЗАЕЗД ОКОНЧЕН')
                  )}
                </h2>
                {(panel.status !== 'title' || panel.highScore > 0) && (
                  <p>
                    {panel.status === 'over'
                      ? locale === 'uk'
                        ? `Рахунок ${panel.score} · Рекорд ${panel.highScore}`
                        : `Счёт ${panel.score} · Рекорд ${panel.highScore}`
                      : `Рекорд ${panel.highScore}`}
                  </p>
                )}
                <button
                  type="button"
                  disabled={!ready}
                  onClick={() => {
                    changeRide('tapStart');
                    canvasRef.current?.focus();
                  }}
                >
                  {!ready
                    ? t('Загрузка трассы…')
                    : panel.status === 'title'
                      ? t('Начать заезд')
                      : panel.status === 'paused'
                        ? t('Продолжить')
                        : t('Ещё раз')}
                </button>
                {panel.status !== 'title' && (
                  <p className="game-start-hint">{t('Пробел или касание')}</p>
                )}
              </div>
            </div>
          )}
          {panel.status === 'playing' && panel.message && (
            <p className="game-message" role="status">
              {panel.message}
            </p>
          )}
        </div>
        <section
          aria-label={t('Игровая панель')}
          className="border-t border-white/15 text-sm leading-relaxed text-slate-200"
        >
          <div className="grid gap-5 p-4 sm:p-5 lg:grid-cols-[1.3fr_1fr_1fr]">
            <div className="game-controls" onContextMenu={(event) => event.preventDefault()}>
              <div className="grid grid-cols-2 gap-3">
                <div role="group" aria-label={t('Смена полосы')} className="grid gap-2">
                  <h2 className="game-controls-title">{t('Полоса')}</h2>
                  <TouchBtn
                    label={t('На полосу выше')}
                    text={t('Выше')}
                    arrow="↑"
                    onHold={(v) => hold('left', v)}
                  />
                  <TouchBtn
                    label={t('На полосу ниже')}
                    text={t('Ниже')}
                    arrow="↓"
                    onHold={(v) => hold('right', v)}
                  />
                </div>
                <div role="group" aria-label="Трюки" className="grid gap-2">
                  <h2 className="game-controls-title">Трюки</h2>
                  <TouchBtn
                    label={t('Прыжок')}
                    text={t('Прыжок')}
                    onHold={(v) => {
                      if (v) changeRide('tapStart');
                      hold('jump', v);
                    }}
                  />
                  <TouchBtn
                    label={t('Вилли (удерживать)')}
                    text={t('Вилли')}
                    hint={t('держать')}
                    onHold={(v) => hold('wheelie', v)}
                  />
                </div>
              </div>
              <p className="game-key-hint mt-2 text-xs text-slate-400">
                {t('↑ / ↓ — полосы · W или ← — вилли (удерживать) · Пробел — прыжок')}
              </p>
            </div>
            <div>
              <div className="flex items-center gap-4">
                <div
                  aria-hidden="true"
                  className="h-[60px] w-[82px] shrink-0"
                  style={{
                    backgroundImage: `url(${riderRideUrl})`,
                    backgroundSize: '185px 139px',
                    backgroundPosition: '-4px -5px',
                    imageRendering: 'pixelated',
                  }}
                />
                <div>
                  <p className="text-2xl font-bold tabular-nums">
                    {panel.speed}{' '}
                    <span className="text-xs font-normal text-slate-400">{t('км/ч')}</span>
                  </p>
                  <p
                    className={`text-xs font-semibold ${panel.balance > 75 ? 'text-red-400' : 'text-amber-300'}`}
                  >
                    {panel.balance > 75 ? 'Опусти колесо!' : t('Баланс вилли')}
                  </p>
                </div>
              </div>
              <div
                className="mt-3 flex gap-1"
                role="meter"
                aria-label={t('Баланс вилли')}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={panel.balance}
              >
                {Array.from({ length: 12 }, (_, i) => (
                  <span
                    key={i}
                    className="h-2.5 flex-1 rounded-sm"
                    style={{
                      backgroundColor:
                        i < Math.ceil((panel.balance / 100) * 12)
                          ? i < 6
                            ? '#3dd68c'
                            : i < 9
                              ? '#f0c419'
                              : '#e11d2e'
                          : '#272b37',
                    }}
                  />
                ))}
              </div>
              <p className="mt-2 text-xs text-slate-400">
                {panel.bank > 0
                  ? locale === 'uk'
                    ? `Опусти колесо: +${panel.bank} очок`
                    : `Опусти колесо: +${panel.bank} очков`
                  : t('Опусти колесо до заполнения шкалы.')}
              </p>
            </div>
            <div>
              <h2 className="mb-3 [font-family:inherit] text-xs font-semibold tracking-wide text-amber-300">
                {t('БОНУСЫ')}
              </h2>
              <div className="grid grid-cols-3 gap-2 text-center text-xs">
                <div>
                  <BonusIcon kind="coin" className="mx-auto mb-2" />
                  <p>{t('Монеты')}</p>
                  <p className="text-slate-400">+80 ×{panel.multiplier}</p>
                </div>
                <div>
                  <BonusIcon kind="mult" className="mx-auto mb-2" />
                  <p>{t('Вилли')}</p>
                  <p className="text-slate-400">бонус 8 с</p>
                </div>
                <div>
                  <BonusIcon kind="star" className="mx-auto mb-2" />
                  <p>Щит</p>
                  <p className="text-slate-400">{t('защита 4 с')}</p>
                </div>
              </div>
            </div>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-white/10 px-4 py-3 text-xs sm:px-5">
            <p className="text-slate-400">{t('3 жизни · Рекорд сохраняется в браузере')}</p>
            <button
              type="button"
              aria-label={t('Музыка')}
              aria-pressed={musicEnabled}
              onClick={toggleMusic}
              className="ml-auto min-h-11 rounded-md border border-white/15 px-3 py-2 font-medium hover:bg-white/10 aria-pressed:text-amber-300"
            >
              <span aria-hidden="true">♫ </span>
              {t(musicEnabled ? 'Музыка вкл.' : 'Музыка выкл.')}
            </button>
            <button
              type="button"
              aria-label={t('Звуковые эффекты')}
              aria-pressed={effectsEnabled}
              onClick={toggleEffects}
              className="min-h-11 rounded-md border border-white/15 px-3 py-2 font-medium hover:bg-white/10 aria-pressed:text-amber-300"
            >
              {t(effectsEnabled ? 'Эффекты вкл.' : 'Эффекты выкл.')}
            </button>
            <button
              type="button"
              onClick={() => changeRide('togglePause')}
              className="rounded-md border border-white/15 px-3 py-2 font-medium hover:bg-white/10"
            >
              {panel.status === 'paused' ? t('Продолжить') : 'Пауза'}{' '}
              <span className="ml-2 text-slate-400">P / Esc</span>
            </button>
          </div>
        </section>
      </div>
    </div>
  );
}

function TouchBtn({
  label,
  text,
  arrow,
  hint,
  onHold,
}: {
  label: string;
  text: string;
  arrow?: string;
  hint?: string;
  onHold: (pressed: boolean) => void;
}) {
  const pointer = useRef<number | null>(null);
  const release = (id: number) => {
    if (pointer.current !== id) return;
    pointer.current = null;
    onHold(false);
  };
  return (
    <button
      type="button"
      className="game-control"
      aria-label={label}
      onPointerDown={(e) => {
        if (e.button !== 0 || pointer.current !== null) return;
        e.preventDefault();
        pointer.current = e.pointerId;
        e.currentTarget.setPointerCapture(e.pointerId);
        onHold(true);
      }}
      onPointerUp={(e) => release(e.pointerId)}
      onPointerCancel={(e) => release(e.pointerId)}
      onLostPointerCapture={(e) => release(e.pointerId)}
      onKeyDown={(e) => {
        if (e.key !== 'Enter' && e.key !== ' ') return;
        e.preventDefault();
        e.stopPropagation();
        if (!e.repeat) onHold(true);
      }}
      onKeyUp={(e) => {
        if (e.key !== 'Enter' && e.key !== ' ') return;
        e.preventDefault();
        e.stopPropagation();
        onHold(false);
      }}
      onBlur={() => {
        if (pointer.current === null) onHold(false);
      }}
      onClick={(e) => {
        // Assistive technology may activate a button without pointer or key events.
        if (e.detail === 0) {
          onHold(true);
          onHold(false);
        }
      }}
    >
      {arrow && (
        <span aria-hidden="true" className="game-control-arrow">
          {arrow}
        </span>
      )}
      {text}
      {hint && <small>{hint}</small>}
    </button>
  );
}
