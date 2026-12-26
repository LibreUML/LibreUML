import { useState } from "react";
import {
  BookOpen,
  Bug,
  Map,
  Info,
  Rocket,
  Keyboard,
  Star,
} from "lucide-react";
import { MenubarTrigger } from "../../../../../components/ui/menubar/MenubarTrigger";
import { MenubarItem } from "../../../../../components/ui/menubar/MenubarItem";
import { useTranslation } from "react-i18next";
import { useUiStore } from "../../../../../store/uiStore";
import HelpDocumentationModal from "../../modals/HelpDocumentationModal";
import { useIsErFile } from "../../../hooks/useIsErFile";
import { APP_VERSION } from "../../../../../appVersion";

export function HelpMenuContent({ onOpenDocs }: { onOpenDocs: () => void }) {
  const { t } = useTranslation();
  const openKeyboardShortcuts = useUiStore((s) => s.openKeyboardShortcuts);
  const toggleGetStarted = useUiStore((s) => s.toggleGetStarted);
  const hasGuide = useIsErFile(); // only ER diagrams have a guide so far

  const openFeedback = useUiStore((s) => s.openFeedback);
  const reportIssue = () => openFeedback();
  const openRoadmap = () => window.open("https://github.com/LibreUML/LibreUML/blob/main/roadmap.md", "_blank", "noopener,noreferrer");
  const openStarRepo = () => window.open("https://github.com/LibreUML/LibreUML", "_blank", "noopener,noreferrer");

  const showAbout = () => {
    alert(t('menubar.help.aboutText', { version: APP_VERSION }));
  };

  return (
    <>
      {hasGuide && (
        <MenubarItem
          label={t("menubar.help.gettingStarted")}
          icon={<Rocket className="w-4 h-4" />}
          onClick={toggleGetStarted}
        />
      )}

      <MenubarItem
        label={t("menubar.help.keyboardShortcuts")}
        icon={<Keyboard className="w-4 h-4" />}
        onClick={openKeyboardShortcuts}
      />

      <div className="h-px bg-surface-border my-1" />

      <MenubarItem
        label={t("menubar.help.documentation")}
        icon={<BookOpen className="w-4 h-4" />}
        onClick={onOpenDocs}
      />

      <MenubarItem
        label={t("menubar.help.reportIssue")}
        icon={<Bug className="w-4 h-4" />}
        onClick={reportIssue}
      />

      <div className="h-px bg-surface-border my-1" />

      <MenubarItem
        label={t("menubar.help.roadmap")}
        icon={<Map className="w-4 h-4" />}
        onClick={openRoadmap}
      />

      <MenubarItem
        label={t("menubar.help.starRepo")}
        icon={<Star className="w-4 h-4" />}
        onClick={openStarRepo}
      />

      <MenubarItem
        label={t("menubar.help.about")}
        icon={<Info className="w-4 h-4" />}
        onClick={showAbout}
      />
    </>
  );
}

export function HelpMenu() {
  const { t } = useTranslation();
  const [isDocsOpen, setIsDocsOpen] = useState(false);

  return (
    <>
      <MenubarTrigger label={t("menubar.help.title")}>
        <HelpMenuContent onOpenDocs={() => setIsDocsOpen(true)} />
      </MenubarTrigger>

      <HelpDocumentationModal
        isOpen={isDocsOpen}
        onClose={() => setIsDocsOpen(false)}
      />
    </>
  );
}