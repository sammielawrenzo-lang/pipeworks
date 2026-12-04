import worker from '../dist/server/index.js';
import {handleVercelRequest} from '../server/vercel.mjs';

export default {
  fetch(request) {
    return handleVercelRequest(request, process.env, worker);
  }
};
