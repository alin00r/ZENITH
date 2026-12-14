import { Component, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { UiService } from '@core/services/ui.service';

@Component({ imports: [RouterLink], templateUrl: './not-found.component.html' })
export class NotFoundComponent {
  ui = inject(UiService);
}
