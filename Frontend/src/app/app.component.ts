import { Component, inject } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { UiService } from '@core/services/ui.service';
import { SeoService } from '@core/services/seo.service';

@Component({
  selector: 'zenith-root',
  imports: [RouterOutlet],
  templateUrl: './app.component.html',
})
export class AppComponent {
  ui = inject(UiService);
  constructor() {
    inject(SeoService).init();
  }
}
