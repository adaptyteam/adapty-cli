/** The door of the Retention Messaging resource: re-exports only, no code of its own. */
export { retentionAbTestStatuses, validateRetentionAbTestChange } from './ab-tests.js';
export { isEveryone, segmentTemplates, showToTypes, validateAudienceChange, validateShowTo } from './audiences.js';
export { changeIconPaths, validateChangeShape } from './change.js';
export { validateMessageChange } from './conflicts.js';
export { createIconPaths, planCreate, validateCreateFile, validateCreateImages } from './create.js';
export { messageForm } from './form.js';
export { RETENTION_IMAGE_MAX_BYTES, validateRetentionImage } from './image.js';
export {
    retentionMessageStates,
    retentionMessageTypes,
    retentionModes,
    retentionOrderings,
    retentionStatusActions,
    retentionStatusFilters,
} from './model.js';
export { retentionReportBreakdowns, validateRetentionReport } from './report.js';
export { retentionMessaging } from './resource.js';
export { planUpdate, validateUpdateImages } from './update.js';

export type {
    AbTestVariantInput,
    RetentionAbTest,
    RetentionAbTestAnswer,
    RetentionAbTestChange,
    RetentionAbTestList,
    RetentionAbTestResults,
} from './ab-tests.js';
export type {
    AudienceChange,
    AudienceWho,
    AudienceWriteScope,
    CreateAudienceInput,
    RetentionAudience,
    RetentionAudienceCreatedAnswer,
    RetentionAudienceList,
    RetentionAudienceListAnswer,
    SegmentTemplate,
    ShowTo,
} from './audiences.js';
export type { BulletChange, LocalizationChange, MessageChange, ProductChange } from './change.js';
export type { CreateMessageFile, CreateMessageImages } from './create.js';
export type {
    ImageFile,
    MessageWritePlan,
    PlanSwitchSuggestions,
    ProductSuggestions,
    PromoOfferSuggestions,
    RealtimeUrl,
    RetentionMessage,
    RetentionMessageAnswer,
    RetentionMessageList,
    RetentionMode,
    RetentionSetupStatus,
    RetentionStatusAction,
} from './model.js';
export type { RetentionReport, RetentionReportBreakdown, RetentionReportInput, RetentionReportRow } from './report.js';
export type { RetentionMessagingApi } from './resource.js';
export type { UpdateMessageImages } from './update.js';
