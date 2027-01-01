import { NgModule } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterModule, Routes } from '@angular/router';

import { IonicModule } from '@ionic/angular';

import { SharedModule } from '../shared';

import { AboutPage } from './about.page';
import { ConnectionPage } from './connection.page';
import { DisplayPage } from './display.page';
import { firmwareCanDeactivateGuard } from './firmware.page';
import { FirmwarePage } from './firmware.page';
import { LicensesPage } from './licenses.page';
import { LoggingMenu } from './logging.menu';
import { LoggingPage } from './logging.page';
import { NotificationsPage } from './notifications.page';
import { ProtocolPage } from './protocol.page';
import { ProfileTransferPage } from './profile-transfer.page';
import { SettingsPage } from './settings.page';
import { VoicePage } from './voice.page';

const routes: Routes = [
  {
    path: '',
    component: SettingsPage
  },
  {
    path: 'display',
    component: DisplayPage
  },
  {
    path: 'track-transfer',
    component: ProfileTransferPage,
    data: {section: 'tracks'}
  },
  {
    path: 'garage-transfer',
    component: ProfileTransferPage,
    data: {section: 'vehicles'}
  },
  {
    path: 'driver-transfer',
    component: ProfileTransferPage,
    data: {section: 'drivers'}
  },
  {
    path: 'profiles',
    component: ProfileTransferPage
  },
  {
    path: 'about',
    component: AboutPage
  },
  {
    path: 'protocol',
    component: ProtocolPage
  },
  {
    path: 'logging',
    component: LoggingPage
  },
  {
    path: 'licenses',
    component: LicensesPage
  },
  {
    path: 'connection',
    component: ConnectionPage
  },
  {
    path: 'notifications',
    component: NotificationsPage
  },
  {
    path: 'voice',
    component: VoicePage
  },
  {
    path: 'firmware',
    component: FirmwarePage,
    canDeactivate: [firmwareCanDeactivateGuard]
  }
];

@NgModule({
  declarations: [
    AboutPage,
    ConnectionPage,
    DisplayPage,
    FirmwarePage,
    LicensesPage,
    LoggingMenu,
    LoggingPage,
    NotificationsPage,
    ProtocolPage,
    ProfileTransferPage,
    VoicePage,
    SettingsPage
  ],
  exports: [
    RouterModule
  ],
  imports: [
    CommonModule,
    FormsModule,
    IonicModule,
    RouterModule.forChild(routes),
    SharedModule
  ]
})
export class SettingsModule {}
