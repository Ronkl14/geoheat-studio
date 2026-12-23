import { useEffect, useRef } from 'react';
import { X } from 'lucide-react';
import { demoText } from '../data/demo';
import { downloadCsv } from '../services/csvExport';

export default function HelpDialog({ onClose }: { onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    dialog.current?.showModal();
  }, []);
  return (
    <dialog
      ref={dialog}
      aria-labelledby="help-title"
      onClose={onClose}
      onClick={(event) => event.target === dialog.current && dialog.current.close()}
    >
      <div className="dialog-body">
        <div className="dialog-head">
          <h2 id="help-title">Mapping your own data</h2>
          <button className="icon-button" onClick={() => dialog.current?.close()}>
            <X size={18} aria-label="Close" />
          </button>
        </div>
        <ol>
          <li>
            <b>Open a file.</b> CSV or Excel (.xlsx), with column names in the first row and one
            record per row.
          </li>
          <li>
            <b>Check the columns.</b> GeoHeat Studio suggests which column is which. Change anything
            it got wrong, and see which rows could not be mapped and why.
          </li>
          <li>
            <b>Explore and export.</b> Filter by category or date, adjust the heatmap, then export
            the rows or an image of the map.
          </li>
        </ol>
        <h3>What a file can look like</h3>
        <div className="table-scroll" tabIndex={0} role="region" aria-label="Example file">
          <table>
            <thead>
              <tr>
                {['site', 'latitude', 'longitude', 'count', 'group', 'date'].map((name) => (
                  <th key={name}>{name}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              <tr>
                {['Lisbon', '38.7223', '-9.1393', '12', 'Raptors', '2024-03-18'].map((cell) => (
                  <td key={cell}>{cell}</td>
                ))}
              </tr>
              <tr>
                {['Haifa', '32.7940', '34.9896', '4', 'Owls', '2024-04-02'].map((cell) => (
                  <td key={cell}>{cell}</td>
                ))}
              </tr>
            </tbody>
          </table>
        </div>
        <ul>
          <li>
            Only the location is required: latitude and longitude in degrees (WGS 84), or place
            names that you match one by one.
          </li>
          <li>
            For place names, add country and state columns. They separate places that share a name,
            and countries can be written in many languages or as a code, such as IL.
          </li>
          <li>Column names and order do not matter. Unused columns are kept in the export.</li>
          <li>
            Also read: decimal commas, 51°30′26″N notation, semicolon and tab separators, and any
            script, including right-to-left.
          </li>
          <li>Files can be up to 50 MB. Older .xls files must be saved as .xlsx first.</li>
        </ul>
        <h3>Example files</h3>
        <p className="link-row">
          <button className="link" onClick={() => downloadCsv(demoText, 'geoheat-demo.csv')}>
            Demo survey (CSV)
          </button>
          <a className="link" href="/examples/geoheat-example.xlsx" download>
            Demo survey (Excel)
          </a>
          <a className="link" href="/examples/place-names.csv" download>
            Place names without coordinates (CSV)
          </a>
        </p>
        <p className="hint">All example data is synthetic.</p>
        <h3>What leaves your computer</h3>
        <p>
          Your file does not. Two things do: requests for map images of the area you are viewing,
          which go to OpenStreetMap servers, and the text of a place search when you press Search.
          To avoid map requests too, choose the land outline as base map under Style.
        </p>
      </div>
    </dialog>
  );
}
