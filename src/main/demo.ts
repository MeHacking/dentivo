// Made-up patients for development only (never real patients).

import type { Repo } from './repo';

const LAST = ['Petrović', 'Jovanović', 'Nikolić', 'Marković', 'Đorđević', 'Stojanović', 'Ilić', 'Pavlović', 'Kovačević', 'Živković'];
const FIRST = ['Marko', 'Jelena', 'Nikola', 'Milica', 'Stefan', 'Ana', 'Đorđe', 'Ivana', 'Luka', 'Tijana'];
const SERVICES: [string, string, string][] = [
  ['36', 'Kl', 'Kompozitna plomba, dve površine'],
  ['11, 21', '', 'Uklanjanje kamenca'],
  ['46', 'Kp', 'Vađenje nerva, prva poseta'],
  ['46', 'L', 'Punjenje kanala'],
  ['18', 'R', 'Vađenje korena'],
  ['24', 'Ks', 'Zamena plombe'],
];

export function addDemoPatients(repo: Repo, count = 12): number {
  for (let i = 0; i < count; i++) {
    const year = 1950 + ((i * 7) % 60);
    const p = repo.createPatient({
      recordNo: null,
      jmbg: '',
      lastName: LAST[i % LAST.length],
      firstName: FIRST[(i * 3) % FIRST.length],
      birthDate: `${year}-${String((i % 12) + 1).padStart(2, '0')}-${String((i % 27) + 1).padStart(2, '0')}`,
      address: `Izmišljena ${i + 1}, Beograd`,
      phone: `060 000 ${String(100 + i)}`,
      anamnesis: i % 3 === 0 ? 'Alergija na penicilin (izmišljeno).' : '',
    });
    for (let j = 0; j < i % 4; j++) {
      const [teeth, diagnosis, service] = SERVICES[(i + j) % SERVICES.length];
      repo.createIntervention(p.id, { date: `2026-${String((j % 11) + 1).padStart(2, '0')}-1${j}`, teeth, diagnosis, service, note: '' });
    }
  }
  return count;
}
