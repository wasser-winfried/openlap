import { Directive, ElementRef, HostBinding, HostListener, Input, OnChanges } from '@angular/core';
import { LoggingService } from '../services/logging.service';

// Flood only from the edges so white decals enclosed by the car stay intact.
function clearBackground({width, height, data}: ImageData) {
  const queue = new Uint32Array(width * height);
  let count = 0;
  function visit(index: number) {
    const i = index * 4;
    if (data[i + 3] == 255 && Math.min(data[i], data[i + 1], data[i + 2]) >= 245) {
      data[i + 3] = 0;
      queue[count++] = index;
    }
  }
  for (let x = 0; x < width; x++) {
    visit(x);
    visit((height - 1) * width + x);
  }
  for (let y = 1; y < height - 1; y++) {
    visit(y * width);
    visit((y + 1) * width - 1);
  }
  if (count < width + height) {
    return false;
  }
  for (let i = 0; i < count; i++) {
    const index = queue[i];
    if (index % width) visit(index - 1);
    if (index % width < width - 1) visit(index + 1);
    if (index >= width) visit(index - width);
    if (index < queue.length - width) visit(index + width);
  }
  return count < queue.length;
}

@Directive({selector: 'img[carPhoto]', standalone: false})
export class CarPhotoDirective implements OnChanges {
  @Input() carPhoto: string;
  @Input() removeWhite = true;
  @HostBinding('src') src: string;

  constructor(private element: ElementRef<HTMLImageElement>, private logger: LoggingService) {}

  ngOnChanges() {
    const image = this.element.nativeElement;
    image.hidden = false;
    if (this.removeWhite && this.carPhoto.startsWith('https://')) {
      image.crossOrigin = 'anonymous';
    } else {
      image.removeAttribute('crossorigin');
    }
    this.src = this.carPhoto;
  }

  @HostListener('load')
  loaded() {
    const image = this.element.nativeElement;
    if (!this.removeWhite || this.src != this.carPhoto || image.currentSrc != this.carPhoto ||
        (!image.crossOrigin && !this.carPhoto.startsWith('data:image/'))) {
      return;
    }
    const scale = Math.min(1, 320 / image.naturalWidth, 200 / image.naturalHeight);
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
    const context = canvas.getContext('2d');
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    const pixels = context.getImageData(0, 0, canvas.width, canvas.height);
    if (clearBackground(pixels)) {
      context.putImageData(pixels, 0, 0);
      this.src = canvas.toDataURL('image/png');
    }
  }

  @HostListener('error')
  failed() {
    const image = this.element.nativeElement;
    if (image.crossOrigin) {
      this.logger.debug('Retrying car photo without background removal');
      image.removeAttribute('crossorigin');
    } else {
      this.logger.warn('Car photo unavailable');
      image.hidden = true;
    }
  }
}
