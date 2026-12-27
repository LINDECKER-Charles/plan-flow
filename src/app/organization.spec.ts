import { empty, duplicate } from './documents';
import { tagNames, matchesTag } from './tag-filter';
import { linkedImages } from './icon-picker';

describe('Classement des publications', () => {
  it('retrouve le même groupe indépendamment de la casse et copie les tags', () => {
    const template = empty('template');
    template.tags = ['Skyrim', 'Épisode 10'];
    const copy = duplicate(template, 'publication');
    copy.tags[1] = 'Épisode 2';
    copy.tags.push('SKYRIM');
    expect(tagNames([template, copy])).toEqual(['Épisode 2', 'Épisode 10', 'Skyrim']);
    expect(matchesTag(copy, 'skyrim')).toBe(true);
    expect(matchesTag(copy, 'Épisode 10')).toBe(false);
    expect(matchesTag(template, '')).toBe(true);
  });
  it('propose seulement les images liées, dédupliquées, pour l’icône', () => {
    const doc = empty('publication');
    const field = { id: 'a', label: 'Image', min: 0, max: null };
    doc.steps[0]!.fields = [
      { ...field, kind: 'image', values: ['a.png', ' b.jpg ', '', 'a.png'] },
      { ...field, id: 'b', kind: 'video', values: ['video.mp4'] },
    ];
    expect(linkedImages(doc)).toEqual(['a.png', 'b.jpg']);
  });
});
