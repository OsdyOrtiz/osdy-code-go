import type { Session } from '../protocol';
import { appendPage } from '../sessions';

const first: Session = { id: 'first', title: 'First', modified: '2026-12-09T12:00:00Z' };
const second: Session = { id: 'second', title: 'Second', modified: '2026-12-09T11:00:00Z' };
const third: Session = { id: 'third', title: 'Third', modified: '2026-12-09T10:00:00Z' };

describe('appendPage', () => {
  it('appends new sessions in page order', () => {
    expect(appendPage([first], [second, third])).toEqual([first, second, third]);
  });

  it('dedupes by id across and within pages, keeping the first version', () => {
    const list = [first];
    const page = [{ ...first, title: 'Changed first' }, second, { ...second, title: 'Changed second' }, third];
    expect(appendPage(list, page)).toEqual([first, second, third]);
    expect(list).toEqual([first]);
    expect(page).toHaveLength(4);
  });

  it('leaves the loaded sessions unchanged for an empty page', () => {
    expect(appendPage([first, second], [])).toEqual([first, second]);
  });
});
