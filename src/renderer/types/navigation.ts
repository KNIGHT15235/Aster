export const MainView = {
  Workspace: 'workspace',
  Cowork: 'cowork',
  Experts: 'experts',
  Kits: 'kits',
  Skills: 'skills',
  Connectors: 'mcp',
  ScheduledTasks: 'scheduledTasks',
  Library: 'library',
  PluginPanel: 'pluginPanel',
} as const;
export type MainView = typeof MainView[keyof typeof MainView];
