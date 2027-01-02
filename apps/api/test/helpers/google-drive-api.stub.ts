import type { IGoogleDriveApi } from '#domain/adapters/google-drive.interface';

/** Google Drive, configured and answering nothing until a spec says what. */
export function googleDriveApi(
  answers: Partial<jest.Mocked<IGoogleDriveApi>> = {},
): jest.Mocked<IGoogleDriveApi> {
  return {
    isConfigured: jest.fn().mockReturnValue(true),
    serviceAccountEmail: jest.fn().mockReturnValue('frapp@drive.test'),
    proofCode: jest.fn().mockReturnValue('frapp-k3x9qm2p'),
    getItem: jest.fn(),
    listChildren: jest.fn(),
    download: jest.fn(),
    exportAs: jest.fn(),
    userTokenInfo: jest.fn(),
    getItemAs: jest.fn(),
    shareWithServiceAccount: jest.fn(),
    unshare: jest.fn(),
    readAccess: jest.fn(),
    giveAccess: jest.fn(),
    changeAccess: jest.fn(),
    takeAccess: jest.fn(),
    setLimited: jest.fn(),
    ...answers,
  };
}
