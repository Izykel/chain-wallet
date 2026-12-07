import { useState } from 'react';
import { ActivityList } from '../components/ActivityList';
import { Segmented } from '../components/Field';
import { PageHeader } from '../components/PageHeader';
import { useAppState, useUser } from '../hooks/useAppState';

type Filter = 'all' | 'pending' | 'completed';

export default function Activity() {
  const user = useUser();
  const { transactions } = useAppState();
  const [filter, setFilter] = useState<Filter>('all');
  const mine = transactions.filter((t) => t.userId === user.id && (filter === 'all' || (filter === 'pending' ? t.status === 'pending' : t.status !== 'pending')));
  return (
    <div className="narrow-lg">
      <PageHeader title="Activity" subtitle="Every movement in your wallet." back />
      <Segmented
        label="Filter activity"
        value={filter}
        onChange={setFilter}
        options={[
          { value: 'all', label: 'All' },
          { value: 'pending', label: 'Pending' },
          { value: 'completed', label: 'Settled' },
        ]}
      />
      <div className="mt-16">
        <ActivityList items={mine} />
      </div>
    </div>
  );
}
