import { NgModule } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule, ReactiveFormsModule } from '@angular/forms';

import { IonicModule } from '@ionic/angular';

import { SharedModule } from '../shared';

import { LeaderboardModule } from './leaderboard';
import { RaceControlModule } from './race-control';
import { RmsMenu } from './rms.menu';
import { RmsPage } from './rms.page';
import { RaceHistoryPage } from './race-history.page';
import { RaceAnalysisComponent } from './race-analysis.component';
import { DriverProfilesComponent } from './driver-profiles.component';
import { ChampionshipsPage } from './championships.page';
import { TracksPage } from './tracks.page';
import { RaceSettingsComponent } from './race-settings.component';
import { RaceTitleComponent } from './race-title.component';
import { RaceBreakComponent } from './race-break.component';
import { ResultsTableComponent } from './results-table.component';
import { AppRoutingModule } from '../app-routing.module';

@NgModule({
  declarations: [
    RmsMenu,
    RmsPage,
    RaceHistoryPage,
    RaceAnalysisComponent,
    DriverProfilesComponent,
    ChampionshipsPage,
    TracksPage,
    RaceSettingsComponent,
    RaceTitleComponent,
    RaceBreakComponent,
    ResultsTableComponent,
  ],
  exports: [
    RmsPage,
    RaceSettingsComponent,
    RaceTitleComponent
  ],
  imports: [
    AppRoutingModule,
    CommonModule,
    FormsModule,
    ReactiveFormsModule,
    IonicModule,
    LeaderboardModule,
    RaceControlModule,
    SharedModule
  ]
})
export class RmsModule {}
