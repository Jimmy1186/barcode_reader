import { array, number, object, string } from 'yup';
import * as chalk from 'chalk';
import { format } from 'util';
import * as config from 'config';
import * as jsYaml from 'js-yaml';

// console.log(
//   chalk.blue(
//     'Load config with following files: ',
//     format(config.util.getConfigSources().map((c) => c.name)),
//   ),
// );

const schema = object({
  REGISTERED_READERS: array(array(string()).length(3)).min(1).required(),
});

const parsed = schema.validateSync(config);

export const { REGISTERED_READERS } = parsed;
export const READERS = parsed.REGISTERED_READERS.map(
  ([readerId, ip, port]) => ({
    readerId: Number(readerId),
    ip,
    port: Number(port),
  }),
);
