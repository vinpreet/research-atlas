export interface Preset {
  title: string;
  institutionId: string;
  institutionName: string;
  place: string;
  keywords: string[];
  blurb: string;
}

/** Example searches on the landing page; deliberately spread across countries and fields. */
export const PRESETS: Preset[] = [
  {
    title: 'Robots that bend',
    institutionId: 'I63966007',
    institutionName: 'Massachusetts Institute of Technology',
    place: 'Cambridge, USA',
    keywords: ['robotics', 'soft materials'],
    blurb: 'Where robotics meets materials science, and which labs bridge the two.',
  },
  {
    title: 'Water in a warming world',
    institutionId: 'I185261750',
    institutionName: 'University of Toronto',
    place: 'Toronto, Canada',
    keywords: ['climate', 'hydrology'],
    blurb: 'Climate and hydrology researchers, and how the two topics have grown.',
  },
  {
    title: 'Design from nature',
    institutionId: 'I98358874',
    institutionName: 'Delft University of Technology',
    place: 'Delft, Netherlands',
    keywords: ['biomimicry', 'water reuse', 'machine learning'],
    blurb: 'A small emerging topic set beside a very large one, at a technical university.',
  },
];
