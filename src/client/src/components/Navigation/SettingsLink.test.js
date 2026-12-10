import React from 'react';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import SettingsLink from './SettingsLink';
import useIsPhone from '../../hooks/useIsPhone';

jest.mock('../../hooks/useIsPhone');

test.each([[false], [true]])('reads Settings and points to /shortcuts (phone: %s)', (isPhone) => {
    useIsPhone.mockReturnValue(isPhone);
    render(<MemoryRouter><SettingsLink /></MemoryRouter>);
    const link = screen.getByRole('link', { name: 'Settings' });
    expect(link.getAttribute('href')).toBe('/shortcuts');
    expect(link.className).toContain('neon-button');
});
