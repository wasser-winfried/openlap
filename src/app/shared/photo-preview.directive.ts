import { Directive, ElementRef, HostListener, Input, OnDestroy } from '@angular/core';

@Directive({selector: 'img[carPhoto], img[photoPreview]', standalone: false})
export class PhotoPreviewDirective implements OnDestroy {
  @Input() disablePhotoPreview = false;
  private preview?: HTMLImageElement;
  private listeners?: AbortController;

  constructor(private element: ElementRef<HTMLImageElement>) {}

  @HostListener('pointerenter', ['$event'])
  show(event: PointerEvent) {
    const image = this.element.nativeElement;
    if (this.disablePhotoPreview || event.pointerType != 'mouse' || !image.naturalWidth || this.preview) {
      return;
    }
    const rect = image.getBoundingClientRect();
    const width = Math.min(360, window.innerWidth - 24);
    const height = Math.min(225, window.innerHeight - 24);
    if (rect.width >= width && rect.height >= height) {
      return;
    }
    const preview = new Image();
    preview.className = 'photo-preview';
    preview.alt = '';
    preview.referrerPolicy = 'no-referrer';
    preview.src = image.currentSrc;
    preview.width = width;
    preview.height = height;
    const left = rect.right + 12 + width <= window.innerWidth ? rect.right + 12 : rect.left - width - 12;
    const top = left >= 0 ? rect.top + (rect.height - height) / 2 :
      rect.top >= height + 12 ? rect.top - height - 12 : rect.bottom + 12;
    preview.style.left = Math.max(12, left) + 'px';
    preview.style.top = Math.max(12, Math.min(top, window.innerHeight - height - 12)) + 'px';
    document.body.appendChild(preview);
    this.preview = preview;
    this.listeners = new AbortController();
    const {signal} = this.listeners;
    window.addEventListener('scroll', () => this.hide(), {capture: true, signal});
    window.addEventListener('resize', () => this.hide(), {signal});
    window.addEventListener('keydown', () => this.hide(), {signal});
  }

  @HostListener('pointerleave')
  @HostListener('pointerdown')
  @HostListener('load')
  hide() {
    this.listeners?.abort();
    this.preview?.remove();
    this.preview = undefined;
  }

  ngOnDestroy() {
    this.hide();
  }
}
