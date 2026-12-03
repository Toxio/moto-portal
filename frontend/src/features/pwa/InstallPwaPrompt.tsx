import { t } from '@/lib/language';
import { Button } from '@/components/ui/Button';
import { Modal } from '@/components/ui/Modal';
import { useInstallPwa } from '@/hooks/useInstallPwa';

export function InstallPwaPrompt() {
  const { open, isIosGuide, canNativeInstall, isInstalling, close, dismiss, install } =
    useInstallPwa();

  return (
    <Modal open={open} onClose={close} title={t('Добавить La Moto на экран')}>
      <div className="space-y-4">
        <p className="text-muted text-sm">
          {t(
            'Установите приложение на главный экран — быстрый доступ к объявлениям, карте и 3D-моделям.',
          )}
        </p>

        {isIosGuide ? (
          <ol className="text-muted list-decimal space-y-2 pl-5 text-sm">
            <li>{t('Нажмите «Поделиться» в Safari')}</li>
            <li>{t('Выберите «На экран Домой»')}</li>
            <li>{t('Подтвердите добавление')}</li>
          </ol>
        ) : (
          <p className="text-sm text-white/90">
            {t('Нажмите «Установить», чтобы добавить ярлык La Moto на рабочий стол телефона.')}
          </p>
        )}

        <div className="flex flex-wrap gap-3 pt-2">
          {canNativeInstall && (
            <Button className="flex-1" onClick={install} disabled={isInstalling}>
              {isInstalling ? t('Установка…') : t('Установить')}
            </Button>
          )}
          <Button
            variant={canNativeInstall ? 'outline' : 'primary'}
            className="flex-1"
            onClick={dismiss}
          >
            {canNativeInstall ? t('Позже') : t('Понятно')}
          </Button>
        </div>
      </div>
    </Modal>
  );
}
