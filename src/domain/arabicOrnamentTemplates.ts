export {
  type OrnamentPackId,
  type OrnamentTemplatePack,
  type OrnamentTemplateSpec,
  type TemplateInsertMode,
} from './arabicOrnaments/ornamentTypesAndBuilders';

export {
  ALL_ORNAMENT_TEMPLATES,
  ORNAMENT_TEMPLATE_PACKS,
  getOrnamentTemplateById,
} from './arabicOrnaments/ornamentTemplateCatalog';

export {
  getTemplateInsertionStatusMap,
  insertTemplatePackIntoProject,
  type InsertTemplatePackResult,
  type TemplateProjectStatus,
} from './arabicOrnaments/ornamentPackInsertion';
