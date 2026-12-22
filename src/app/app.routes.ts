import { Routes } from '@angular/router';

export const routes: Routes = [
  { path: '', pathMatch: 'full', redirectTo: 'lineup' },
  { path: 'lineup', loadComponent: () => import('./pages/lineup').then((m) => m.LineupPage), title: 'כוחות להיום' },
  { path: 'players', loadComponent: () => import('./pages/players').then((m) => m.PlayersPage), title: 'שחקנים' },
  { path: 'rankings', loadComponent: () => import('./pages/rankings').then((m) => m.RankingsPage), title: 'בניית דירוגים' },
  { path: 'calibrate', loadComponent: () => import('./pages/calibrate').then((m) => m.CalibratePage), title: 'כיול שחקן' },
  { path: 'chemistry', loadComponent: () => import('./pages/chemistry').then((m) => m.ChemistryPage), title: 'כימיה' },
  { path: 'data', loadComponent: () => import('./pages/data').then((m) => m.DataPage), title: 'נתונים והיסטוריה' },
  { path: '**', redirectTo: 'lineup' },
];
