/** A static panorama. The horizon is continuous even when the card changes width. */
export function Nightscape() {
  return (
    <svg className="aw-sky" viewBox="0 0 1100 226" aria-hidden="true" preserveAspectRatio="xMaxYMid slice">
      <defs>
        <linearGradient id="aw-night" x1="0" y1="0" x2=".24" y2="1">
          <stop stopColor="#18213a" /><stop offset=".56" stopColor="#355671" /><stop offset="1" stopColor="#71a8ad" />
        </linearGradient>
        <radialGradient id="aw-glow" cx=".84" cy=".75" r=".34" gradientTransform="translate(0 -1.8) scale(1 3.4)">
          <stop stopColor="#f9d9ac" /><stop offset=".49" stopColor="#9bbfbc" stopOpacity=".55" /><stop offset="1" stopColor="#89b0c0" stopOpacity="0" />
        </radialGradient>
        <linearGradient id="aw-vignette">
          <stop stopColor="#152e3b" /><stop offset=".4" stopColor="#152e3b" stopOpacity=".85" /><stop offset=".84" stopColor="#152e3b" stopOpacity="0" />
        </linearGradient>
      </defs>
      <path fill="url(#aw-night)" d="M0 0h1100v226H0z" />
      <path fill="url(#aw-glow)" d="M0 0h1100v226H0z" />
      {Array.from({ length: 86 }, (_, i) => (
        <circle key={i} fill="#fff7de" cx={511 + (i * 347.41 % 585)} cy={5 + (i * i * 13.66 % 119)}
          r={i % 7 ? 0.6 : 1.2} opacity={0.3 + (i % 6) / 10} />
      ))}
      <circle cx="903" cy="96" r="37" fill="#ffeed2" opacity=".14" />
      <circle cx="903" cy="96" r="29" fill="#fff1d3" />
      <path fill="#b0c7c1" d="M502 164 638 120 706 146 742 121 755 122 783 111 829 142 875 131 923 146 975 111 1085 136 1100 130V226H500Z"/>
      <path fill="#789da4" d="M500 158 618 149 656 152 705 137 744 155 823 129 843 129 873 146 908 153 986 128 1017 119 1100 113V226H500Z"/>
      <path fill="#537b88" d="M535 172 635 122 688 144 729 151 756 148 840 163 873 164 911 176 1012 137 1046 130 1100 99V226H535Z"/>
      <path fill="#326071" d="M530 181 645 147 684 147 743 168 802 173 850 192 900 173 967 170 996 156 1031 151 1100 120V226H530Z" />
      <path fill="#234756" d="M530 151 Q650 169 700 184L816 204 919 199 1100 159V226H530Z" />
      {Array.from({ length: 91 }, (_, i) => {
        const x = 590 + i * 5.9;
        const y = 221 - Math.abs(x - 834) * .17;
        const s = .25 + (i * 19 % 17) * .057;
        return <path key={i} fill="#173744" transform={'translate(' + x + ' ' + y + ') scale(' + s + ')'} d="M0 -45 -5 -30 -3 -31 -9 -20 -6 -21 -13 -8 -8 -9 -18 4H18L8 -9 13 -8 6 -21 9 -20 3 -31 5 -30Z" />;
      })}
      <path fill="#173744" d="M500 153 834 219 1100 174V226H500Z"/>
      <path fill="url(#aw-vignette)" d="M0 0h1100v226H0z" />
      <path d="M720 50l2.1 8.1L730 60l-7.9 2.1L720 70l-2-7.9-8-2.1 8-1.9ZM1013 35l1 4 4 1-4 1-1 4-1-4-4-1 4-1Z" fill="#fff4cf" />
    </svg>
  );
}
