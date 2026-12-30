import { Component } from '@angular/core';
import { DisplayService } from '../services';
import type { DisplayOptions } from '../app-settings';

type ChoiceKey = 'mode' | 'density' | 'images' | 'hideControls';

@Component({
  templateUrl: 'display.page.html',
  standalone: false
})
export class DisplayPage {
  readonly selectors: {key: ChoiceKey, label: string, choices: [DisplayOptions[ChoiceKey], string][]}[] = [
    {key: 'mode', label: 'Display mode', choices: [
      ['auto', 'Automatic'], ['mobile', 'Mobile'], ['tablet', 'Tablet'], ['desktop', 'Desktop'], ['tv', 'TV']
    ]},
    {key: 'density', label: 'Row density', choices: [
      ['auto', 'Automatic'], ['compact', 'Compact'], ['normal', 'Normal'], ['spacious', 'Spacious']
    ]},
    {key: 'images', label: 'Car image', choices: [
      ['auto', 'Automatic'], ['off', 'None'], ['small', 'Small'], ['medium', 'Medium'], ['large', 'Large']
    ]},
    {key: 'hideControls', label: 'Hide race controls', choices: [
      ['never', 'Never'], ['auto', 'Automatic'], ['always', 'Always']
    ]}
  ];

  constructor(public display: DisplayService) {}

  select(key: ChoiceKey, value: DisplayOptions[ChoiceKey]) {
    return this.display.save({[key]: value});
  }
}
