// Netlify runs this after every successful deploy, so a fresh site has a paper right away
// instead of waiting up to half an hour for the schedule.
import { refresh } from './refresh.mjs';

export default async () => {
  const done = await refresh();
  console.log('watercooler refresh after deploy', done);
  return new Response('ok');
};
