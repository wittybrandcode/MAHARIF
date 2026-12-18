import { ArrowClockwise, Cloud, Play, TerminalWindow } from '@phosphor-icons/react';
import type { BuildArtifact, BuildJob } from '../../domain/types';
import { useUiLocale } from '../../i18n/uiLocale';
import type {
  RemoteValidationResponse,
  ShapeTestResponse,
} from '../../services/fontEngineClient';
import { StudioCheckbox } from '../ui/StudioCheckbox';
import { StudioSelect } from '../ui/StudioSelect';

export interface RemoteFontEnginePanelProps {
  shouldShowServerSection: boolean;
  showAdvancedServer: boolean;
  isEngineConfigured: boolean;
  isConnected: boolean;
  isMockMode: boolean;
  checkingStatus: boolean;
  requiredReady: number;
  requiredTotal: number;
  blockingErrors: number;
  formatOtf: boolean;
  formatTtf: boolean;
  canSubmitBuild: boolean;
  submittingBuild: boolean;
  activePollingJobId: string | null;
  validatingRemote: boolean;
  remoteError: string | null;
  remoteValidation: RemoteValidationResponse | null;
  realArtifacts: BuildArtifact[];
  selectedArtifactId: string;
  shapeTestText: string;
  runningShapeTest: boolean;
  shapeTestError: string | null;
  shapeTestResult: ShapeTestResponse | null;
  buildJobs: BuildJob[];
  onSetShowAdvancedServer: (next: boolean) => void;
  onRefreshStatus: () => void;
  onSetFormatOtf: (next: boolean) => void;
  onSetFormatTtf: (next: boolean) => void;
  onSubmitBuild: () => void;
  onRunRemoteValidation: () => void;
  onSetSelectedArtifactId: (id: string) => void;
  onSetShapeTestText: (text: string) => void;
  onRunShapeTest: () => void;
}

export function RemoteFontEnginePanel({
  shouldShowServerSection,
  showAdvancedServer,
  isEngineConfigured,
  isConnected,
  isMockMode,
  checkingStatus,
  requiredReady,
  requiredTotal,
  formatOtf,
  formatTtf,
  canSubmitBuild,
  submittingBuild,
  activePollingJobId,
  validatingRemote,
  remoteError,
  remoteValidation,
  realArtifacts,
  selectedArtifactId,
  shapeTestText,
  runningShapeTest,
  shapeTestError,
  shapeTestResult,
  buildJobs,
  onSetShowAdvancedServer,
  onRefreshStatus,
  onSetFormatOtf,
  onSetFormatTtf,
  onSubmitBuild,
  onRunRemoteValidation,
  onSetSelectedArtifactId,
  onSetShapeTestText,
  onRunShapeTest,
}: RemoteFontEnginePanelProps) {
  const { tr } = useUiLocale();

  if (!shouldShowServerSection) {
    return (
      <div className="rounded-[8px] border border-white/[0.07] bg-[#1A1E26] px-4 py-2.5 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-[11px] text-[#7D8594]">
          <Cloud className="w-3.5 h-3.5" />
          <span>{tr('External Font Engine (Optional)', 'محرك البناء الخارجي (اختياري)')}</span>
        </div>
        <button
          type="button"
          data-testid="toggle-advanced-server-mode"
          onClick={() => onSetShowAdvancedServer(!showAdvancedServer)}
          className="studio-btn h-6 px-2.5 text-[10.5px] rounded-[5px] cursor-pointer"
        >
          {tr('Advanced Server Mode', 'وضع الخادم المتقدم')}
        </button>
      </div>
    );
  }

  return (
    <section
      data-testid="external-font-engine-section"
      className="rounded-[8px] border border-white/[0.08] bg-[#1A1E26] overflow-hidden divide-y divide-white/[0.06]"
    >
      <div className="px-4 py-3 bg-[#181C24] flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-[12.5px] font-semibold text-[#F5F7FA]">
          <TerminalWindow className="w-4 h-4 text-[#A8B0BE]" />
          <span>{tr('External Font Engine', 'محرك البناء الخارجي')}</span>
          <span className="text-[10.5px] font-mono text-[#7D8594] font-normal">
            {isConnected
              ? tr('Connected', 'متصل')
              : isMockMode
                ? tr('Dry-run', 'تجريبي')
                : tr('Unconfigured', 'غير مهيأ')}
          </span>
        </div>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            disabled={checkingStatus}
            onClick={onRefreshStatus}
            className="studio-btn h-6 px-2 text-[10px] rounded-[5px] flex items-center gap-1 cursor-pointer"
          >
            <ArrowClockwise className={`w-3 h-3 ${checkingStatus ? 'animate-spin' : ''}`} />
            <span>{tr('Refresh', 'تحديث')}</span>
          </button>
          {!isEngineConfigured && (
            <button
              type="button"
              data-testid="toggle-advanced-server-mode"
              onClick={() => onSetShowAdvancedServer(false)}
              className="studio-btn h-6 px-2 text-[10px] rounded-[5px] cursor-pointer"
            >
              {tr('Hide', 'إخفاء')}
            </button>
          )}
        </div>
      </div>

      <div className="p-4 space-y-3 text-[11px]">
        <div className="flex flex-wrap items-center justify-between gap-2 text-[#7D8594]">
          <span>
            {tr('Required glyphs ready', 'المحارف الأساسية الجاهزة')}:{' '}
            <span dir="ltr" className="font-mono text-[#E6E9EF]">
              {requiredReady}/{requiredTotal}
            </span>
          </span>
          <div className="flex items-center gap-3">
            <label className="flex items-center gap-1.5 cursor-pointer text-[#E6E9EF]">
              <StudioCheckbox
                checked={formatOtf}
                onChange={(e) => onSetFormatOtf(e.target.checked)}
              />
              <span dir="ltr" className="font-mono">
                OTF
              </span>
            </label>
            <label className="flex items-center gap-1.5 cursor-pointer text-[#E6E9EF]">
              <StudioCheckbox
                checked={formatTtf}
                onChange={(e) => onSetFormatTtf(e.target.checked)}
              />
              <span dir="ltr" className="font-mono">
                TTF
              </span>
            </label>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={!canSubmitBuild}
            onClick={onSubmitBuild}
            className="studio-btn-elevated h-7 px-3 text-[11px] rounded-[5px] disabled:opacity-40 flex items-center gap-1.5 cursor-pointer"
          >
            <Play className="w-3 h-3" />
            <span>
              {submittingBuild || activePollingJobId
                ? tr('Building…', 'جارٍ البناء…')
                : tr('Run Remote Build', 'تشغيل البناء الخارجي')}
            </span>
          </button>

          <button
            type="button"
            disabled={!isEngineConfigured || validatingRemote}
            onClick={onRunRemoteValidation}
            className="studio-btn h-7 px-3 text-[11px] rounded-[5px] disabled:opacity-40 cursor-pointer"
          >
            {validatingRemote ? tr('Validating…', 'جارٍ الفحص…') : tr('Remote Validate', 'فحص الخادم')}
          </button>
        </div>

        {remoteError && (
          <div className="px-3 py-2 rounded-[6px] bg-[#EF4444]/[0.09] border border-[#EF4444]/30 text-[#FCA5A5]">
            {remoteError}
          </div>
        )}

        {remoteValidation && (
          <div className="px-3 py-2 rounded-[6px] bg-[#14171D] border border-white/[0.06] text-[#E6E9EF]">
            {remoteValidation.checkedBy}: {remoteValidation.issues.length}{' '}
            {tr('finding(s)', 'ملاحظات')}
          </div>
        )}

        {realArtifacts.length > 0 && (
          <div className="pt-2 space-y-2 border-t border-white/[0.06]">
            <div className="flex items-center gap-1.5">
              <StudioSelect
                size="xs"
                wrapperClassName="flex-1 min-w-0"
                value={selectedArtifactId}
                onChange={(e) => onSetSelectedArtifactId(e.target.value)}
              >
                {realArtifacts.map((art) => (
                  <option key={art.id} value={art.id}>
                    {art.filename}
                  </option>
                ))}
              </StudioSelect>
              <button
                type="button"
                disabled={!selectedArtifactId || runningShapeTest}
                onClick={onRunShapeTest}
                className="studio-btn h-6 px-2.5 text-[10px] rounded-[5px] disabled:opacity-40 cursor-pointer shrink-0"
              >
                {runningShapeTest ? tr('Shaping…', 'جارٍ الاختبار…') : tr('Shape Test', 'اختبار الربط')}
              </button>
            </div>
            <input
              type="text"
              dir="rtl"
              value={shapeTestText}
              onChange={(e) => onSetShapeTestText(e.target.value)}
              className="w-full h-7 px-2.5 rounded-[5px] bg-[#111419] border border-white/[0.08] text-[11px] text-[#F5F7FA]"
            />
            {shapeTestError && <p className="text-[#FCA5A5]">{shapeTestError}</p>}
            {shapeTestResult && (
              <p dir="ltr" className="text-[10px] font-mono text-[#A8DC63]">
                {shapeTestResult.shaperVersion} · {shapeTestResult.glyphs.length} glyphs
              </p>
            )}
          </div>
        )}

        {buildJobs.length > 0 && (
          <div className="pt-2 space-y-1 border-t border-white/[0.06]">
            {buildJobs.slice(0, 3).map((job) => (
              <div
                key={job.id}
                className="flex items-center justify-between text-[10px] font-mono text-[#7D8594]"
              >
                <span className="truncate">{job.id}</span>
                <span>{job.status}</span>
              </div>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
