import PropTypes from 'prop-types';
import React from 'react';
import styles from './block-search.css';

/**
 * PictoBlox-style search box at the top of the block palette (over the flyout column).
 * Type a word and the palette shows only the blocks that match it.
 * @param {object} props - value, onChange(text), left/width of the palette column, inputRef
 * @returns {React.Element} search box
 */
const BlockSearch = ({inputRef, left, value, width, onChange}) => (
    <div
        className={styles.blockSearch}
        style={{left: `${left}px`, width: `${width}px`}}
    >
        <input
            aria-label="Search blocks"
            className={styles.input}
            placeholder="Search blocks"
            ref={inputRef}
            spellCheck={false}
            type="text"
            value={value}
            onChange={e => onChange(e.target.value)} // eslint-disable-line react/jsx-no-bind
            onKeyDown={e => { // eslint-disable-line react/jsx-no-bind
                if (e.key === 'Escape') onChange('');
            }}
        />
        {value ? (
            <button
                aria-label="Clear search"
                className={styles.clear}
                title="Clear search"
                type="button"
                onClick={() => onChange('')} // eslint-disable-line react/jsx-no-bind
            >{'✕'}</button>
        ) : null}
    </div>
);

BlockSearch.propTypes = {
    inputRef: PropTypes.func,
    left: PropTypes.number.isRequired,
    onChange: PropTypes.func.isRequired,
    value: PropTypes.string.isRequired,
    width: PropTypes.number.isRequired
};

export default BlockSearch;
