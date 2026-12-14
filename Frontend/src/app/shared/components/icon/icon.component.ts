import { Component, input } from '@angular/core';

@Component({ selector: 'z-icon', templateUrl: './icon.component.html', host: { class: 'icon' } })
export class IconComponent {
  name = input('spark');
}
