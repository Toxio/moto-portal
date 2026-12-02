import kyivRiver from './assets/sprites/kyiv-river.webp';
import kyivPodil from './assets/sprites/kyiv-podil.webp';
import kyivMaidan from './assets/sprites/kyiv-maidan.webp';
import poplar from './assets/sprites/poplar.png';
import chestnut from './assets/sprites/chestnut.png';
import truckSheetUrl from './assets/sprites/truck-sheet.png';
import decorSheetUrl from './assets/sprites/decor-sheet.png';
import bonusSheetUrl from './assets/sprites/bonus-sheet.png';
import holesSheetUrl from './assets/sprites/holes-sheet.png';
import carsSheetUrl from './assets/sprites/cars-sheet.png';
import policeSheetUrl from './assets/sprites/police-patrol.png';
import riderRideUrl from './assets/sprites/rider-ride.png';
import riderWheelieUrl from './assets/sprites/rider-wheelie.png';

const rrModules = import.meta.glob<string>('./assets/sprites/rr/*.png', {
  eager: true,
  import: 'default',
});

const URLS: Record<string, string> = {
  kyivRiver,
  kyivPodil,
  kyivMaidan,
  poplar,
  chestnut,
  truckSheet: truckSheetUrl,
  decorSheet: decorSheetUrl,
  bonusSheet: bonusSheetUrl,
  holesSheet: holesSheetUrl,
  carsSheet: carsSheetUrl,
  policeSheet: policeSheetUrl,
  riderRide: riderRideUrl,
  riderWheelie: riderWheelieUrl,
};
for (const [path, url] of Object.entries(rrModules)) {
  const file = path.split('/').pop() ?? path;
  URLS[file.replace(/\.png$/i, '')] = url;
}

const cache: Record<string, HTMLImageElement> = {};

export function spr(name: string): HTMLImageElement | undefined {
  return cache[name];
}

export function loadSprites(): Promise<void> {
  const jobs = Object.entries(URLS).map(
    ([name, url]) =>
      new Promise<void>((resolve) => {
        const img = new Image();
        img.onload = () => {
          cache[name] = img;
          resolve();
        };
        img.onerror = () => resolve();
        img.src = url;
      }),
  );
  return Promise.all(jobs).then(() => undefined);
}

export function blitImg(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  x: number,
  y: number,
  scale = 1,
) {
  const w = (img.width * scale) | 0;
  const h = (img.height * scale) | 0;
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(img, 0, 0, img.width, img.height, x | 0, y | 0, w, h);
}

/** Draw a sprite so its bottom edge sits on `groundY`. */
export function blitGround(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  x: number,
  groundY: number,
  scale = 1,
) {
  const h = (img.height * scale) | 0;
  blitImg(ctx, img, x, groundY - h, scale);
}
