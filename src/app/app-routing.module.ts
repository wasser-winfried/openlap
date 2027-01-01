import { NgModule } from '@angular/core';
import { PreloadAllModules, RouterModule, Routes } from '@angular/router';

import { ChampionshipsPage, RaceHistoryPage, RmsPage, TracksPage } from './rms';
import { DriversPage } from './drivers';
import { GaragePage } from './tuning';

const routes: Routes = [
  {
    path: '',
    redirectTo: 'rms/practice',
    pathMatch: 'full'
  },
  {
    path: 'rms/:mode',
    component: RmsPage
  },
  {
    path: 'championships',
    component: ChampionshipsPage
  },
  {
    path: 'history',
    component: RaceHistoryPage
  },
  {
    path: 'drivers',
    component: DriversPage
  },
  {
    path: 'garage',
    component: GaragePage
  },
  {
    path: 'tuning',
    component: GaragePage,
    data: {tab: 'Controllers'}
  },
  {
    path: 'tracks',
    component: TracksPage
  },
  {
    path: 'settings/tracks',
    redirectTo: 'tracks',
    pathMatch: 'full'
  },
  {
    path: 'settings',
    loadChildren: () => import('./settings/settings.module').then(m => m.SettingsModule)
  },
  { 
    path: '**', 
    component: RmsPage 
  }
];

@NgModule({
  imports: [
    RouterModule.forRoot(routes, { 
      preloadingStrategy: PreloadAllModules,
      useHash: true
    })
  ],
  exports: [RouterModule]
})
export class AppRoutingModule {}
