import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import '../../../../../i18n/config';
import i18n from 'i18next';
import HelpDocumentationModal from '../HelpDocumentationModal';
import { version } from '../../../../../../package.json';

const open = () => render(<HelpDocumentationModal isOpen onClose={() => {}} />);

describe('help window', () => {
  afterEach(async () => {
    cleanup();
    await i18n.changeLanguage('en');
  });

  it('opens in the language of the app', async () => {
    await i18n.changeLanguage('es');
    open();
    expect(screen.getByText('Ayuda y Hoja de Ruta')).toBeTruthy();
  });

  it('lets the reader switch language from inside', async () => {
    await i18n.changeLanguage('es');
    open();
    fireEvent.click(screen.getByText('English'));
    expect(screen.getByText('Help & Roadmap')).toBeTruthy();
  });

  it('names the version of this build, and no other', () => {
    open();
    const text = document.body.textContent ?? '';
    const named = [...text.matchAll(/v(\d+\.\d+\.\d+)/g)].map((m) => m[1]);
    expect(named.length).toBeGreaterThan(0);
    expect(new Set(named)).toEqual(new Set([version]));
  });
});
