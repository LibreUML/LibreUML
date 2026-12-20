import { FolderTree, Package, Wrench, UserCircle, Cloud, Github, Bug, MonitorPlay, History } from "lucide-react";
import { useTranslation } from "react-i18next";
import { useUiStore } from "../../../../store/uiStore";
import { useLayoutStore } from "../../../../store/layout.store";
import { useWorkspaceStore } from '../../../../store/workspace.store';
import { useVFSStore } from '../../../../store/project-vfs.store';
import type { VFSFile } from '../../../../core/domain/vfs/vfs.types';

export type ActivityTab = "structure" | "packages" | "tools" | "profile" | "cloud" | "github" | "history" | null;

interface ActivityBarProps {
  activeTab: ActivityTab;
  onTabChange: (tab: ActivityTab) => void;
}

export default function ActivityBar({ activeTab, onTabChange }: ActivityBarProps) {
  const { t } = useTranslation();
  const toggleGetStarted = useUiStore((s) => s.toggleGetStarted);
  const isGetStartedOpen = useUiStore((s) => s.isGetStartedOpen);
  const activeTabId = useWorkspaceStore((s) => s.activeTabId);
  const isErFile = useVFSStore((s) => {
    const node = activeTabId ? s.project?.nodes[activeTabId] : undefined;
    return node?.type === 'FILE' && (node as VFSFile).diagramType === 'ER_DIAGRAM';
  });
  const { isLeftPanelOpen, toggleLeftPanel } = useLayoutStore();

  const handleTabClick = (tab: ActivityTab) => {
    if (activeTab === tab) {
      onTabChange(null);
      if (isLeftPanelOpen) {
        toggleLeftPanel();
      }
    } else {
      onTabChange(tab);
      if (!isLeftPanelOpen) {
        toggleLeftPanel();
      }
    }
  };

  return (
    <aside className="w-12 border-r border-surface-border bg-surface-primary flex flex-col items-center py-2 gap-1 z-20">
      <ActivityBarIcon
        icon={<FolderTree className="w-5 h-5" />}
        label={t('activityBar.projectStructure')}
        isActive={activeTab === "structure"}
        onClick={() => handleTabClick("structure")}
      />
      
      <ActivityBarIcon
        icon={<Package className="w-5 h-5" />}
        label={t('activityBar.packageExplorer')}
        isActive={activeTab === "packages"}
        onClick={() => handleTabClick("packages")}
      />

      <ActivityBarIcon
        icon={<Wrench className="w-5 h-5" />}
        label={t('activityBar.modelingTools')}
        isActive={activeTab === "tools"}
        onClick={() => handleTabClick("tools")}
      />

      <ActivityBarIcon
        icon={<UserCircle className="w-5 h-5" />}
        label={t('activityBar.userProfile')}
        isActive={activeTab === "profile"}
        onClick={() => handleTabClick("profile")}
      />

      <ActivityBarIcon
        icon={<Cloud className="w-5 h-5" />}
        label={t('activityBar.cloudSync')}
        isActive={activeTab === "cloud"}
        onClick={() => handleTabClick("cloud")}
      />

      <ActivityBarIcon
        icon={<Github className="w-5 h-5" />}
        label={t('activityBar.githubIntegration')}
        isActive={activeTab === "github"}
        onClick={() => handleTabClick("github")}
      />

      <ActivityBarIcon
        icon={<History className="w-5 h-5" />}
        label="Undo History"
        isActive={activeTab === "history"}
        onClick={() => handleTabClick("history")}
      />

      <div className="mt-auto" />

      {/* Only ER diagrams have a guide so far. */}
      {isErFile && (
      <button
        onClick={toggleGetStarted}
        title={t("activityBar.getStarted")}
        className={`w-10 h-10 flex items-center justify-center rounded-md transition-all duration-200 ${
          isGetStartedOpen
            ? "text-purple-400 bg-purple-500/10"
            : "text-text-muted hover:text-text-primary hover:bg-surface-hover"
        }`}
      >
        <MonitorPlay className="w-5 h-5" />
      </button>
      )}

      <a
        href="https://forms.gle/GBTnWcmEMV1EryMZ8"
        target="_blank"
        rel="noopener noreferrer"
        title="Report Bug"
        className="w-10 h-10 flex items-center justify-center rounded-md text-text-muted hover:text-text-primary hover:bg-surface-hover transition-all duration-200"
      >
        <Bug className="w-5 h-5" />
      </a>
    </aside>
  );
}

interface ActivityBarIconProps {
  icon: React.ReactNode;
  label: string;
  isActive: boolean;
  onClick: () => void;
}

function ActivityBarIcon({ icon, label, isActive, onClick }: ActivityBarIconProps) {
  return (
    <button
      onClick={onClick}
      title={label}
      className={`
        w-10 h-10 flex items-center justify-center rounded-md transition-all duration-200
        ${isActive 
          ? 'bg-surface-hover text-text-primary border-l-2 border-blue-500' 
          : 'text-text-muted hover:text-text-primary hover:bg-surface-hover'
        }
      `}
    >
      {icon}
    </button>
  );
}
