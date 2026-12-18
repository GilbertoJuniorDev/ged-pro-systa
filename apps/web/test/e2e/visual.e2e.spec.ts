import { defineVisualSuite } from './support/visual-check';
import { parseMatrix } from './support/visual-matrix';
import { selectScreens } from './support/visual-screens';

/** Harness de verificação visual. Filtros por variável de ambiente: ver `test/e2e/VISUAL.md`. */
defineVisualSuite(selectScreens(process.env['VISUAL_ROUTES']), parseMatrix(process.env));
