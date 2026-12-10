import React from 'react';
import { render, screen, waitForElementToBeRemoved } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

import ProjectsHome from './ProjectsHome';
import useIsPhone from '../../hooks/useIsPhone';
import { api } from '../../lib/api';

jest.mock('../../hooks/useIsPhone');

jest.mock('../../lib/api', () => ({
    api: { get: jest.fn(), post: jest.fn(), patch: jest.fn(), delete: jest.fn() },
    ApiError: class ApiError extends Error {},
}));

test.each([[false], [true]])('header has Settings to /shortcuts and no Rhythm or Combinations (phone: %s)', async (isPhone) => {
    useIsPhone.mockReturnValue(isPhone);
    api.get.mockResolvedValue([]);
    render(<ProjectsHome />, { wrapper: MemoryRouter });
    await waitForElementToBeRemoved(() => screen.queryByRole('status', { name: /loading/i }));
    expect(screen.getByRole('link', { name: 'Settings' }).getAttribute('href')).toBe('/shortcuts');
    expect(screen.queryByRole('link', { name: 'Combinations' })).toBeNull();
    expect(screen.queryByRole('link', { name: 'Rhythm' })).toBeNull();
});
