// L2: a server's stand-in: takes a data folder's lock, says so, and lives until it is killed.
import { lockData } from '../../server/storage';

await lockData(process.argv[2]);
console.log('held');
setInterval(() => {}, 1000);
