import React from 'react';
import type { LanPort } from '../../types';
import { formatBitrate } from '../../utils/constants';
import { formatRate } from '../../utils/deviceRates';

/**
 * Total traffic of the Freebox ports in use: the only rates the box gives for
 * devices that share a port.
 */
export const PortRates: React.FC<{ ports: LanPort[] }> = ({ ports }) => (
  <table className="w-full text-xs tabular-nums">
    <caption className="pb-1.5 text-left text-[11px] text-gray-400">Ports de la Freebox</caption>
    <tbody>
      {ports.map((port) => (
        <tr
          key={port.id}
          title={[
            `Débit total du port ${port.name}, échanges locaux compris`,
            port.speed ? `Lien à ${formatBitrate(port.speed * 1_000_000)}` : undefined,
          ].filter(Boolean).join(' • ')}
        >
          <th scope="row" className="whitespace-nowrap px-0 py-[3px] text-left font-medium text-gray-200">{port.name}</th>
          {/* No count when the port is only used by devices missing from the LAN list */}
          <td className="pl-3 pr-1 text-gray-500">
            {port.device_count > 0 && <>{port.device_count} appareil{port.device_count > 1 ? 's' : ''}</>}
          </td>
          {/* Fixed width: the panel does not move when the rates change */}
          <td className={`w-[70px] whitespace-nowrap p-0 text-right ${port.rate_down > 0 ? 'text-blue-400' : 'text-gray-500'}`}>
            ↓ {formatRate(port.rate_down)}
          </td>
          <td className={`w-[70px] whitespace-nowrap p-0 text-right ${port.rate_up > 0 ? 'text-emerald-400' : 'text-gray-500'}`}>
            ↑ {formatRate(port.rate_up)}
          </td>
        </tr>
      ))}
    </tbody>
  </table>
);
