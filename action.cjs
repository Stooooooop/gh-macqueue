// Keep the runner entry point independent of the caller's checkout and package type.
import('./src/action.mjs').then(({runAction})=>runAction()).catch(()=>{
  console.error('MacQueue could not read this run. Check the run ID, github.com host, API quota and Actions / Checks read permissions.');
  process.exitCode=1;
});
