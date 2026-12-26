import { act, cleanup, renderHook } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { useResetOn } from '../useResetOn';

afterEach(cleanup);

/** A form holding a copy of the element it edits. */
const useForm = ({ id, name }: { id: string; name: string }) => {
  const [value, setValue] = useState('');
  useResetOn([id], () => setValue(name));
  return { value, setValue };
};

describe('useResetOn', () => {
  it('fills the form on the first render', () => {
    const { result } = renderHook(useForm, { initialProps: { id: 'a', name: 'Order' } });
    expect(result.current.value).toBe('Order');
  });

  it('keeps what the reader typed while the element stays the same', () => {
    const { result, rerender } = renderHook(useForm, { initialProps: { id: 'a', name: 'Order' } });
    act(() => result.current.setValue('Ord'));
    rerender({ id: 'a', name: 'Order' });
    expect(result.current.value).toBe('Ord');
  });

  it('refills for another element, without ever showing the old values', () => {
    const painted: string[] = [];
    const { rerender } = renderHook((p: { id: string; name: string }) => {
      const form = useForm(p);
      painted.push(`${p.id}:${form.value}`);
      return form;
    }, { initialProps: { id: 'a', name: 'Order' } });
    painted.length = 0;

    rerender({ id: 'b', name: 'Client' });

    // The one render with stale values is thrown away before it reaches the screen.
    expect(painted[painted.length - 1]).toBe('b:Client');
    expect(painted).toHaveLength(2);
  });
});
