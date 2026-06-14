"use client";

import { useUser } from "../context/UserContext";

export default function UserSwitcher() {
  const { currentUser, setCurrentUser, users } = useUser();

  if (users.length === 0) return <div className="text-sm text-gray-500 animate-pulse">Loading users...</div>;

  return (
    <div className="flex items-center gap-3">
      <span className="text-sm font-medium text-gray-600">View as:</span>
      <select
        className="form-select rounded-md border-gray-200 text-sm shadow-sm focus:border-indigo-500 focus:ring-indigo-500 bg-white px-3 py-1.5 border outline-none"
        value={currentUser?.id || ""}
        onChange={(e) => {
          const user = users.find((u) => u.id === e.target.value);
          setCurrentUser(user || null);
        }}
      >
        <option value="">Select a User</option>
        {users.map((user) => (
          <option key={user.id} value={user.id}>
            {user.name}
          </option>
        ))}
      </select>
    </div>
  );
}
