import { Component, ElementRef, inject, input, output, viewChild } from '@angular/core';
import type { AfterViewInit } from '@angular/core';
import { UiService } from '@core/services/ui.service';

@Component({ selector: 'z-receipt-dialog', templateUrl: './receipt-dialog.component.html' })
export class ReceiptDialogComponent implements AfterViewInit {
  ui = inject(UiService);
  url = input.required<string>();
  closed = output<void>();
  dialog = viewChild.required<ElementRef<HTMLDialogElement>>('dialog');
  ngAfterViewInit() {
    this.dialog().nativeElement.showModal();
  }
}
