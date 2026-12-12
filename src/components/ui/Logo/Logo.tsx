import React, { useState } from "react";

interface LogoProps {
  src?: string | null;
  alt?: string;
  className?: string;
  style?: React.CSSProperties;
  size?: number;
}

export const Logo: React.FC<LogoProps> = ({
  src,
  alt = "Logo",
  className = "",
  style,
  size = 32,
}) => {
  const [hasError, setHasError] = useState(false);
  // 没有设置 Logo 或加载失败时不显示，不用程序自带的默认 Logo 顶替。
  if (!src || hasError) return null;

  return (
    <div
      className={className}
      style={{
        display: "inline-flex",
        alignItems: "center",
        justifyContent: "center",
        width: size,
        height: size,
        position: "relative",
        flexShrink: 0,
        ...style,
      }}
    >
      <img
        src={src}
        alt={alt}
        onError={() => setHasError(true)}
        style={{
          width: "100%",
          height: "100%",
          objectFit: "contain",
          display: "block",
        }}
      />
    </div>
  );
};
