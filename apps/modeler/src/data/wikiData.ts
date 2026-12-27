export interface WikiArticle {
  id: string;
  category: string;
  subcategory?: string;
  imagePlaceholder: string;
  i18nKey: string;
  relatedIds?: string[];
}

export const wikiData: WikiArticle[] = [
  // ── UML CONCEPTS: Structures ─────────────────────────────────────────────
  {
    id: "concept_class",
    category: "uml_concepts",
    subcategory: "structures",
    imagePlaceholder: "placeholder-uml-class",
    i18nKey: "wiki.concepts.class",
    relatedIds: ["concept_interface", "concept_inheritance"],
  },
  {
    id: "concept_interface",
    category: "uml_concepts",
    subcategory: "structures",
    imagePlaceholder: "placeholder-uml-interface",
    i18nKey: "wiki.concepts.interface",
    relatedIds: ["concept_realization", "concept_class"],
  },
  {
    id: "concept_enumeration",
    category: "uml_concepts",
    subcategory: "structures",
    imagePlaceholder: "placeholder-uml-enum",
    i18nKey: "wiki.concepts.enumeration",
  },

  // ── UML CONCEPTS: Relations ───────────────────────────────────────────────
  {
    id: "concept_association",
    category: "uml_concepts",
    subcategory: "relations",
    imagePlaceholder: "placeholder-uml-association",
    i18nKey: "wiki.concepts.association",
    relatedIds: ["concept_aggregation", "concept_composition"],
  },
  {
    id: "concept_inheritance",
    category: "uml_concepts",
    subcategory: "relations",
    imagePlaceholder: "placeholder-uml-generalization",
    i18nKey: "wiki.concepts.inheritance",
    relatedIds: ["concept_class", "concept_realization"],
  },
  {
    id: "concept_composition",
    category: "uml_concepts",
    subcategory: "relations",
    imagePlaceholder: "placeholder-uml-composition",
    i18nKey: "wiki.concepts.composition",
    relatedIds: ["concept_aggregation", "concept_association"],
  },
  {
    id: "concept_aggregation",
    category: "uml_concepts",
    subcategory: "relations",
    imagePlaceholder: "placeholder-uml-aggregation",
    i18nKey: "wiki.concepts.aggregation",
    relatedIds: ["concept_composition", "concept_association"],
  },
  {
    id: "concept_dependency",
    category: "uml_concepts",
    subcategory: "relations",
    imagePlaceholder: "placeholder-uml-dependency",
    i18nKey: "wiki.concepts.dependency",
    relatedIds: ["concept_realization"],
  },
  {
    id: "concept_realization",
    category: "uml_concepts",
    subcategory: "relations",
    imagePlaceholder: "placeholder-uml-realization",
    i18nKey: "wiki.concepts.realization",
    relatedIds: ["concept_interface", "concept_inheritance"],
  },

  // ── UML CONCEPTS: Diagrams ────────────────────────────────────────────────
  {
    id: "concept_er_diagram",
    category: "uml_concepts",
    subcategory: "diagrams",
    imagePlaceholder: "placeholder-uml-er",
    i18nKey: "wiki.concepts.er_diagram",
    relatedIds: ["feat_er_diagram"],
  },
  {
    id: "concept_activity_diagram",
    category: "uml_concepts",
    subcategory: "diagrams",
    imagePlaceholder: "placeholder-uml-activity",
    i18nKey: "wiki.concepts.activity_diagram",
    relatedIds: ["feat_activity_diagram"],
  },
  {
    id: "concept_state_machine_diagram",
    category: "uml_concepts",
    subcategory: "diagrams",
    imagePlaceholder: "placeholder-uml-state-machine",
    i18nKey: "wiki.concepts.state_machine_diagram",
    relatedIds: ["feat_state_machine_diagram"],
  },
  {
    id: "concept_deployment_diagram",
    category: "uml_concepts",
    subcategory: "diagrams",
    imagePlaceholder: "placeholder-uml-deployment",
    i18nKey: "wiki.concepts.deployment_diagram",
    relatedIds: ["feat_deployment_diagram"],
  },
  {
    id: "concept_component_diagram",
    category: "uml_concepts",
    subcategory: "diagrams",
    imagePlaceholder: "placeholder-uml-component",
    i18nKey: "wiki.concepts.component_diagram",
    relatedIds: ["feat_component_diagram"],
  },
  {
    id: "concept_object_diagram",
    category: "uml_concepts",
    subcategory: "diagrams",
    imagePlaceholder: "placeholder-uml-object",
    i18nKey: "wiki.concepts.object_diagram",
    relatedIds: ["feat_object_diagram"],
  },
  {
    id: "concept_package_diagram",
    category: "uml_concepts",
    subcategory: "diagrams",
    imagePlaceholder: "placeholder-uml-package",
    i18nKey: "wiki.concepts.package_diagram",
    relatedIds: ["feat_package_diagram"],
  },

  // ── UML CONCEPTS: Annotations ─────────────────────────────────────────────
  {
    id: "concept_note",
    category: "uml_concepts",
    subcategory: "annotations",
    imagePlaceholder: "placeholder-uml-note",
    i18nKey: "wiki.concepts.note",
  },

  // ── TOOL FEATURES: Export ─────────────────────────────────────────────────
  {
    id: "feat_export_luml",
    category: "tool_features",
    subcategory: "export",
    imagePlaceholder: "placeholder-export-luml",
    i18nKey: "wiki.features.export_luml",
    relatedIds: ["feat_projects_vs_standalone"],
  },
  {
    id: "feat_export_java",
    category: "tool_features",
    subcategory: "export",
    imagePlaceholder: "placeholder-export-java",
    i18nKey: "wiki.features.export_java",
  },
  {
    id: "feat_export_images",
    category: "tool_features",
    subcategory: "export",
    imagePlaceholder: "placeholder-export-images",
    i18nKey: "wiki.features.export_images",
  },
  {
    id: "feat_export_xmi",
    category: "tool_features",
    subcategory: "export",
    imagePlaceholder: "placeholder-export-xmi",
    i18nKey: "wiki.features.export_xmi",
  },

  // ── TOOL FEATURES: Diagrams ───────────────────────────────────────────────
  {
    id: "feat_architecture_diagrams",
    category: "tool_features",
    subcategory: "diagrams",
    imagePlaceholder: "placeholder-architecture-diagrams",
    i18nKey: "wiki.features.architecture_diagrams",
    relatedIds: ["feat_decision_register"],
  },
  {
    id: "feat_decision_register",
    category: "tool_features",
    subcategory: "diagrams",
    imagePlaceholder: "placeholder-decision-register",
    i18nKey: "wiki.features.decision_register",
    relatedIds: ["feat_architecture_diagrams"],
  },
  {
    id: "feat_er_diagram",
    category: "tool_features",
    subcategory: "diagrams",
    imagePlaceholder: "placeholder-er-diagram",
    i18nKey: "wiki.features.er_diagram",
    relatedIds: ["concept_er_diagram", "feat_export_images"],
  },
  {
    id: "feat_activity_diagram",
    category: "tool_features",
    subcategory: "diagrams",
    imagePlaceholder: "placeholder-activity-diagram",
    i18nKey: "wiki.features.activity_diagram",
    relatedIds: ["concept_activity_diagram", "feat_export_xmi"],
  },
  {
    id: "feat_state_machine_diagram",
    category: "tool_features",
    subcategory: "diagrams",
    imagePlaceholder: "placeholder-state-machine-diagram",
    i18nKey: "wiki.features.state_machine_diagram",
    relatedIds: ["concept_state_machine_diagram", "feat_export_xmi"],
  },
  {
    id: "feat_deployment_diagram",
    category: "tool_features",
    subcategory: "diagrams",
    imagePlaceholder: "placeholder-deployment-diagram",
    i18nKey: "wiki.features.deployment_diagram",
    relatedIds: ["concept_deployment_diagram", "feat_export_xmi"],
  },
  {
    id: "feat_component_diagram",
    category: "tool_features",
    subcategory: "diagrams",
    imagePlaceholder: "placeholder-component-diagram",
    i18nKey: "wiki.features.component_diagram",
    relatedIds: ["concept_component_diagram", "concept_deployment_diagram"],
  },
  {
    id: "feat_object_diagram",
    category: "tool_features",
    subcategory: "diagrams",
    imagePlaceholder: "placeholder-object-diagram",
    i18nKey: "wiki.features.object_diagram",
    relatedIds: ["concept_object_diagram"],
  },
  {
    id: "feat_package_diagram",
    category: "tool_features",
    subcategory: "diagrams",
    imagePlaceholder: "placeholder-package-diagram",
    i18nKey: "wiki.features.package_diagram",
    relatedIds: ["concept_package_diagram"],
  },

  // ── TOOL FEATURES: File Management ───────────────────────────────────────
  {
    id: "feat_projects_vs_standalone",
    category: "tool_features",
    subcategory: "file_management",
    imagePlaceholder: "placeholder-projects",
    i18nKey: "wiki.features.projects_vs_standalone",
    relatedIds: ["feat_autosave"],
  },
  {
    id: "feat_autosave",
    category: "tool_features",
    subcategory: "file_management",
    imagePlaceholder: "placeholder-autosave",
    i18nKey: "wiki.features.autosave",
    relatedIds: ["feat_projects_vs_standalone"],
  },
];
