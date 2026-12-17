import { todayFixtures } from '../modules/today/fixtures';
import mayaPhoto from './maya.svg';
import leoPhoto from './leo.svg';

const maya = { name: 'Maya', photo: mayaPhoto };
const leo = { name: 'Leo', photo: leoPhoto };
const alex = { name: 'Alex Kim' };
const [school, practice, dinner] = todayFixtures.typical.data.events;

export const familyEvents = [
  { ...school, family: [maya, leo] },
  { ...practice, family: [alex] },
  { ...dinner, family: [maya, leo, alex] },
];
