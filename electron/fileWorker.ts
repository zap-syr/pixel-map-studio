/** The entry of the process of the file calls (a utility process, see fileCalls.ts). */
import { answer, type FileRequest } from './fileOps.ts';

process.parentPort.on('message', ({ data }) => {
  void answer(data as FileRequest).then((reply) => process.parentPort.postMessage(reply));
});
